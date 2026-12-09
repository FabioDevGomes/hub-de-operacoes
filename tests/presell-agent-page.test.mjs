import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareAgentPage } from '../src/copy-ficha/presell-agent-page.mjs';

const tracking = { hostname: 'produto.example.com', productKey: 'produto-conta-1234', scriptUrl: 'https://track.example.com/track.js', collectorUrl: 'https://track.example.com/collect.php' };
test('prepara uma cópia com a tag, preservando a página e o link completo', () => {
  const html = '<html><head></head><body><a href="https://example.com/?sub1=a&sub5=b">Oferta</a></body></html>';
  const result = prepareAgentPage(html, tracking);
  assert.equal(result.replace(/<script[^>]+><\/script>\n/, ''), html);
  assert.match(result, /data-product-key="produto-conta-1234"/);
  assert.match(result, /data-presell-host="produto.example.com"/);
});
test('recusa tag existente, HTML ambíguo e atributos inseguros', () => {
  assert.throws(() => prepareAgentPage('<head><script src="https://x/track.js"></script></head>', tracking));
  assert.throws(() => prepareAgentPage('<head></head></head>', tracking));
  assert.throws(() => prepareAgentPage('<head></head>', { ...tracking, scriptUrl: 'https://x/" onload="alert(1)' }));
});
