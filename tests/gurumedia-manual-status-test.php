<?php
declare(strict_types=1);
require __DIR__.'/../tracking-mvp/tools/gurumedia-sales-service.php';

class StatusFakePDO extends PDO {
    public array $row; public array $updates=[]; public bool $race=false;
    public function __construct(array $row) { $this->row=$row; }
    public function prepare(string $query, array $options=[]): PDOStatement|false { return new StatusFakeStatement($this,$query); }
}
class StatusFakeStatement extends PDOStatement {
    public function __construct(private StatusFakePDO $db, private string $query) {}
    public function execute(?array $params=null): bool { if (str_starts_with($this->query,'UPDATE')) $this->db->updates[]=$params; return true; }
    public function fetch(int $mode=PDO::FETCH_DEFAULT, int $cursorOrientation=PDO::FETCH_ORI_NEXT, int $cursorOffset=0): mixed { return $this->db->row; }
    public function rowCount(): int { return $this->db->race?0:1; }
}
$key='22313904-35a6-4f96-8abf-700b1a1595ea';
foreach (['accepted','unknown','partial_success','processed','rejected'] as $status) {
    $db=new StatusFakePDO(['id'=>3,'status'=>'accepted','request_id'=>'existing-request']);
    $called=0;
    $result=gurumedia_sales_google_ads_check_existing($db,$key,function($pdo,$requestId)use($status,&$called){$called++;if($requestId!=='existing-request')throw new Exception('wrong request');return ['status'=>$status,'error_code'=>null];});
    if(!$result['has_submission']||$result['status']!==$status||$called!==1)throw new Exception('incorrect status');
    if(count($db->updates)!==(in_array($status,['processed','rejected'],true)?1:0))throw new Exception('unsafe update');
}
$db=new StatusFakePDO(['id'=>null,'status'=>null,'request_id'=>null]);
$result=gurumedia_sales_google_ads_check_existing($db,$key,function(){throw new Exception('must not call Google');});
if($result['has_submission']||$result['status']!=='not_sent'||count($db->updates)!==0)throw new Exception('missing submission');
$db=new StatusFakePDO(['id'=>3,'status'=>'accepted','request_id'=>'existing-request']);$db->race=true;
try{gurumedia_sales_google_ads_check_existing($db,$key,fn()=>['status'=>'rejected','error_code'=>null]);throw new Exception('race accepted');}catch(RuntimeException $error){if($error->getMessage()!=='sale_status_changed')throw $error;}
echo "manual status ok\n";
