import { test } from 'node:test';
import assert from 'node:assert/strict';
import {findAuctionBookmarks,chooseAuctionBookmark} from '../src/product-diary/auction-bookmarks.mjs';

test('encontra o favorito de leilão em qualquer pasta e rejeita origens ou caminhos diferentes',()=>{
 const tree=[{children:[{title:'Informações',url:'https://ads.google.com/aw/insights/auctioninsights?ocid=1'}, {url:'https://other.example/aw/insights/auctioninsights'}, {url:'https://ads.google.com/aw/campaigns'}, {url:'https://ads.google.com.evil.example/aw/insights/auctioninsights'}]}];
 const result=findAuctionBookmarks(tree);assert.equal(result.length,1);assert.equal(chooseAuctionBookmark(result).status,'ready');
});
test('favoritos múltiplos usam o primeiro encontrado e ausência mantém atalho indisponível',()=>{
 assert.equal(chooseAuctionBookmark([]).status,'missing');
 const result=chooseAuctionBookmark(findAuctionBookmarks([{children:[{url:'https://ads.google.com/aw/insights/auctioninsights?ocid=1'},{url:'https://ads.google.com/aw/insights/auctioninsights?ocid=2'}]}]));
 assert.equal(result.status,'ready');assert.equal(result.bookmark.url,'https://ads.google.com/aw/insights/auctioninsights?ocid=1');
});
