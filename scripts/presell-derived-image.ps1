# Validation of a lossless derivative against the approved source image.
function Test-PresellDerivedImage {
    param([string]$OriginalPath, [string]$DerivedPath, [object]$Proof, [string]$DeliveryId, [string]$ApprovedHash)
    if ($DeliveryId -cnotmatch '^delivery-[A-Za-z0-9-]{1,100}$' -or [string]$Proof.deliveryId -cne $DeliveryId) { throw 'Comprovante de imagem pertence a outra entrega.' }
    if ([string]$Proof.originalSha256 -cne $ApprovedHash -or [string]$Proof.derivedSha256 -cnotmatch '^[a-f0-9]{64}$') { throw 'Comprovante não corresponde à aprovação.' }
    foreach ($path in @($OriginalPath,$DerivedPath)) {
        $item=Get-Item -LiteralPath $path -Force
        if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $item.Length -lt 24 -or $item.Length -gt 5MB) { throw 'Arquivo de imagem inválido.' }
    }
    $original=[IO.File]::ReadAllBytes($OriginalPath); $derived=[IO.File]::ReadAllBytes($DerivedPath)
    $sha=[Security.Cryptography.SHA256]::Create()
    try {
        $hash1=[BitConverter]::ToString($sha.ComputeHash($original)).Replace('-','').ToLowerInvariant()
        $hash2=[BitConverter]::ToString($sha.ComputeHash($derived)).Replace('-','').ToLowerInvariant()
    } finally { $sha.Dispose() }
    if ($hash1 -cne $ApprovedHash -or $hash2 -cne [string]$Proof.derivedSha256) { throw 'Os arquivos não correspondem aos hashes do comprovante.' }
    foreach ($bytes in @($original,$derived)) { if ([BitConverter]::ToString($bytes,0,8) -cne '89-50-4E-47-0D-0A-1A-0A') { throw 'Somente imagens PNG sem perdas são aceitas.' } }
    Add-Type -AssemblyName System.Drawing
    if (-not ('HubPresell.Derivative' -as [type])) {
        Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
namespace HubPresell {
 public static class Derivative {
  public static int Compare(byte[] a, byte[] b, int[] edits, int[] protect) {
   using(var ma=new MemoryStream(a)) using(var mb=new MemoryStream(b))
   using(var ia=Image.FromStream(ma,true,true)) using(var ib=Image.FromStream(mb,true,true)) {
    if(ia.RawFormat.Guid!=ImageFormat.Png.Guid || ib.RawFormat.Guid!=ImageFormat.Png.Guid || ia.Width!=ib.Width || ia.Height!=ib.Height || ia.Width<1 || ia.Height<1 || (long)ia.Width*ia.Height>16000000 || Array.IndexOf(ia.PropertyIdList,274)>=0 || Array.IndexOf(ib.PropertyIdList,274)>=0) throw new Exception("Dimensões, formato ou orientação incompatíveis.");
    int w=ia.Width,h=ia.Height;
    Action<int[]> validate = rs => { if(rs.Length<4 || rs.Length>200 || rs.Length%4!=0) throw new Exception("Áreas inválidas."); for(int i=0;i<rs.Length;i+=4) if(rs[i]<0||rs[i+1]<0||rs[i+2]<=0||rs[i+3]<=0||(long)rs[i]+rs[i+2]>w||(long)rs[i+1]+rs[i+3]>h) throw new Exception("Área fora da imagem."); };
    validate(edits); validate(protect);
    for(int i=0;i<edits.Length;i+=4) for(int j=0;j<protect.Length;j+=4) if(edits[i]<protect[j]+protect[j+2] && protect[j]<edits[i]+edits[i+2] && edits[i+1]<protect[j+1]+protect[j+3] && protect[j+1]<edits[i+1]+edits[i+3]) throw new Exception("Área de edição invade o produto protegido.");
    using(var aa=((Bitmap)ia).Clone(new Rectangle(0,0,w,h),PixelFormat.Format32bppArgb)) using(var bb=((Bitmap)ib).Clone(new Rectangle(0,0,w,h),PixelFormat.Format32bppArgb)) {
     var box=new Rectangle(0,0,w,h); var la=aa.LockBits(box,ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb); var lb=bb.LockBits(box,ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
     try { var ra=new byte[w*4];var rb=new byte[w*4];int changed=0;
      for(int y=0;y<h;y++){Marshal.Copy(IntPtr.Add(la.Scan0,y*la.Stride),ra,0,ra.Length);Marshal.Copy(IntPtr.Add(lb.Scan0,y*lb.Stride),rb,0,rb.Length);
       for(int x=0;x<w;x++){int k=x*4;if(ra[k]==rb[k]&&ra[k+1]==rb[k+1]&&ra[k+2]==rb[k+2]&&ra[k+3]==rb[k+3])continue; bool allowed=false;for(int i=0;i<edits.Length;i+=4)if(x>=edits[i]&&x<edits[i]+edits[i+2]&&y>=edits[i+1]&&y<edits[i+1]+edits[i+3]){allowed=true;break;}if(!allowed)throw new Exception("Alteração fora das áreas declaradas.");changed++;}}
      return changed;
     } finally { aa.UnlockBits(la);bb.UnlockBits(lb); }
    }
   }
  }
 }
}
'@
    }
    $flatten={ param($rectangles) $v=[Collections.Generic.List[int]]::new(); foreach($rect in @($rectangles)) { foreach($key in @('x','y','width','height')) { $n=0; if (-not [int]::TryParse([string]$rect.$key,[ref]$n)) { throw 'Coordenada inválida.' }; $v.Add($n) } }; return ,$v.ToArray() }
    $edit=& $flatten $Proof.editAreas; $protected=& $flatten $Proof.protectedAreas
    $changed=[HubPresell.Derivative]::Compare($original,$derived,$edit,$protected)
    return [PSCustomObject]@{originalSha256=$hash1;derivedSha256=$hash2;changedPixels=$changed;editAreas=$Proof.editAreas;protectedAreas=$Proof.protectedAreas;deliveryId=$DeliveryId}
}
