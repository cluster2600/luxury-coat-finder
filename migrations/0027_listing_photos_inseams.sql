-- Public listing photos checked on 19 December 2026. Keep the offer URL guard
-- so a replacement listing cannot inherit another garment's photograph.
ALTER TABLE shop_finds ADD COLUMN photo_url TEXT CHECK (photo_url LIKE 'https://%');
ALTER TABLE shop_finds ADD COLUMN photo_rotation INTEGER NOT NULL DEFAULT 0 CHECK (photo_rotation IN (-90, 0, 90, 180));

-- Rakuten's original image for 182 returned 404. The same Vector product
-- 201-802604020953 is also listed on Yahoo! Shopping Japan.
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/04_01452_TXxYTgQrN7wgdUAJPkisBGsM/f800/d3710db6.webp?s=3dc71ca0c04b89211aaab3249bc294f4c5b00baa' WHERE id = 1 AND url = 'https://www.vinted.com/items/10973277378';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/03_021e9_HAqDQWw7deVEVek3ixLPKX1S/f800/e7a4ba7b.webp?s=cee54f8a80f9f09a1c7237edf844ebefd306f36f' WHERE id = 2 AND url = 'https://www.vinted.co.uk/items/11149120426';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/06_018e0_YQ6AMj4kpBgbM6jWcyKyugmT/f800/813f48eb.webp?s=b565e1f5e8d194571526182b60158945f1446793' WHERE id = 3 AND url = 'https://www.vinted.co.uk/items/10911730234';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/W0kAAeSwCftqG8Wt/s-l500.jpg' WHERE id = 4 AND url = 'https://www.ebay.com/itm/198808349218';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/03_00489_XkLwMEJXD8FijUWRfyskiaKw/f800/1abf353e.webp?s=e3a57b50bf65da9a4fa9beabdc5bbd1317e06bbd' WHERE id = 5 AND url = 'https://www.vinted.com/items/11227770926';
UPDATE shop_finds SET photo_url = 'https://media-assets.grailed.com/prd/listing/temp/42159d9fcf2141aca25d0258793f0b3f?auto=format' WHERE id = 6 AND url = 'https://www.grailed.com/listings/111329510-giorgio-armani-giorgio-armani-beckham-breasted-suit-blazer-pants-size-52r';
UPDATE shop_finds SET photo_url = 'https://images.vestiairecollective.com/images/resized/w=500,q=75,f=auto,/produit/blue-cotton-emporio-armani-suit-55741719-1_2.jpg' WHERE id = 45 AND url = 'https://us.vestiairecollective.com/men-clothing/suits/emporio-armani/blue-cotton-emporio-armani-suit-55741719.shtml';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/jumblestore/cabinet/06324/2345201206324-01.jpg' WHERE id = 46 AND url = 'https://item.rakuten.co.jp/jumblestore/2345201206324/';
UPDATE shop_finds SET photo_url = 'https://static.mercdn.net/item/detail/orig/photos/m29430992480_1.jpg?1794715345' WHERE id = 47 AND url = 'https://jp.mercari.com/item/m29430992480';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/VAUAAeSwbqtqPmNq/s-l500.jpg' WHERE id = 82 AND url = 'https://www.ebay.com/itm/178257179128';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/MjoAAeSw-kNrIJDh/s-l500.jpg' WHERE id = 86 AND url = 'https://www.ebay.com/itm/267872815228';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/q~UAAeSwyqFrGtzV/s-l500.jpg' WHERE id = 87 AND url = 'https://www.ebay.com/itm/940159156455';
UPDATE shop_finds SET photo_url = 'https://images.vestiairecollective.com/images/resized/w=500,q=75,f=auto,/produit/blue-wool-boglioli-suit-74993895-1_2.jpg' WHERE id = 88 AND url = 'https://www.vestiairecollective.com/men-clothing/suits/boglioli/blue-wool-boglioli-suit-74993895.shtml';
UPDATE shop_finds SET photo_url = 'https://images.vestiairecollective.com/images/resized/w=500,q=75,f=auto,/produit/grey-wool-isaia-suit-74629227-1_2.jpg' WHERE id = 90 AND url = 'https://www.vestiairecollective.com/men-clothing/suits/isaia/grey-wool-isaia-suit-74629227.shtml';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/yJsAAeSwz0Jqi5YW/s-l500.jpg' WHERE id = 91 AND url = 'https://www.ebay.com/itm/940124930924';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/qAEAAeSwe8tq1T9z/s-l500.jpg' WHERE id = 92 AND url = 'https://www.ebay.com/itm/147708169686';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/jdsAAeSwSHNqtsyk/s-l500.jpg' WHERE id = 93 AND url = 'https://www.ebay.com/itm/188984233881';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/pnkAAeSw8NxrI9QA/s-l500.jpg' WHERE id = 94 AND url = 'https://www.ebay.com/itm/900177107456';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/06_01e68_Qm8kqxskkyk4RSKHV7Bw3jE6/f800/4a799c55.webp?s=d796a4c70431c5df6f780b300dc926db6ce6a10c' WHERE id = 95 AND url = 'https://www.vinted.it/items/11093533372';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/06_00386_ZCRVkv4rFcs5kVVAzdPrD7LL/f800/f7b22963.webp?s=5d8085c518827a47d564390d5488db95c15c0f28' WHERE id = 96 AND url = 'https://www.vinted.it/items/9111892879';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/KR8AAeSwygdrAxNV/s-l500.jpg', photo_rotation = -90 WHERE id = 97 AND url = 'https://www.ebay.com/itm/860167855736';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/ryEAAeSwAkdq2V0Q/s-l500.jpg' WHERE id = 98 AND url = 'https://www.ebay.com/itm/407385822163';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/03_01f04_z5Nu9nFWS77FGvcA2EBZDmYL/f800/bc3df6ed.webp?s=6d17f3303626e35b87ec891b09881821f22cd8e9' WHERE id = 99 AND url = 'https://www.vinted.com/items/10984068598';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/2wMAAeSwOzVoyp~B/s-l500.jpg' WHERE id = 100 AND url = 'https://www.ebay.com/itm/297617166242';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/04_01904_na346rkzSGUacFrBEkjQXihH/f800/bfc93d50.webp?s=e3effac6dbe6098153e90c00d746c30fc6d4c395' WHERE id = 101 AND url = 'https://www.vinted.it/items/9000351422';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/GzgAAeSwj~JrEtyC/s-l500.jpg' WHERE id = 102 AND url = 'https://www.ebay.com/itm/407410988049';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/05oAAOSwH0NnnXgD/s-l500.jpg' WHERE id = 103 AND url = 'https://www.ebay.com/itm/377690174323';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/l8IAAeSwYwtq~XVn/s-l500.jpg' WHERE id = 104 AND url = 'https://www.ebay.co.uk/itm/237189957156';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/coeurverre/cabinet/3939/11575133/14175404/imgrc0120597812.jpg' WHERE id = 105 AND url = 'https://item.rakuten.co.jp/coeurverre/41msb2292/';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/yYMAAeSwjFJq2~NR/s-l500.jpg' WHERE id = 106 AND url = 'https://www.ebay.com/itm/407313527023';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/t0AAAeSwxr9qzXkW/s-l500.jpg' WHERE id = 107 AND url = 'https://www.ebay.com/itm/940009714093';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/-QcAAeSwtQhpCMne/s-l500.jpg' WHERE id = 108 AND url = 'https://www.ebay.com/itm/336267587592';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/SzAAAeSwGGlrIIS9/s-l500.jpg' WHERE id = 109 AND url = 'https://www.ebay.com/itm/820482350720';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/m6YAAeSwEItrGJIh/s-l500.jpg' WHERE id = 110 AND url = 'https://www.ebay.com/itm/128241017280';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/05_0206a_TZsEzm1nVsTnU66BEF4WAfGm/f800/f5ed1d81.webp?s=7dbfd3647e553cbaf85d7795e4e43330ea962b97' WHERE id = 111 AND url = 'https://www.vinted.it/items/10853031645';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/WFwAAeSwsjVq39FU/s-l500.jpg' WHERE id = 112 AND url = 'https://www.ebay.com/itm/800842074399';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/UPcAAeSwtM5o2rqv/s-l500.jpg' WHERE id = 113 AND url = 'https://www.ebay.com/itm/317349591160';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/q2AAAeSwyDxrEsAO/s-l500.jpg' WHERE id = 114 AND url = 'https://www.ebay.com/itm/127424711677';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/R5gAAeSwDY9q3ooE/s-l500.jpg' WHERE id = 115 AND url = 'https://www.ebay.com/itm/920074383400';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/leMAAeSwBq9rIBOZ/s-l500.jpg' WHERE id = 116 AND url = 'https://www.ebay.com/itm/920254670480';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/qlEAAOSw4yVnhso8/s-l500.jpg' WHERE id = 117 AND url = 'https://www.ebay.co.uk/itm/227505539368';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/AtYAAeSwr1prIIEM/s-l500.jpg' WHERE id = 118 AND url = 'https://www.ebay.com/itm/267872791974';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/nOIAAOSwTIlcaIP8/s-l500.jpg' WHERE id = 119 AND url = 'https://www.ebay.com/itm/264200280930';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/7xsAAeSwQOlp76q1/s-l500.jpg' WHERE id = 120 AND url = 'https://www.ebay.co.uk/itm/227614329775';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/-1IAAeSwODFq5MnS/s-l500.jpg' WHERE id = 121 AND url = 'https://www.ebay.co.uk/itm/377717501223';
UPDATE shop_finds SET photo_url = 'https://images.vestiairecollective.com/images/resized/w=500,q=75,f=auto,/produit/brown-wool-belvest-suit-73369952-1_2.jpg' WHERE id = 122 AND url = 'https://www.vestiairecollective.com/men-clothing/suits/belvest/brown-wool-belvest-suit-73369952.shtml';
UPDATE shop_finds SET photo_url = 'https://images.vestiairecollective.com/images/resized/w=500,q=75,f=auto,/produit/blue-wool-boglioli-suit-74997754-3_3.jpg' WHERE id = 123 AND url = 'https://www.vestiairecollective.com/men-clothing/suits/boglioli/blue-wool-boglioli-suit-74997754.shtml';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/NP0AAeSw7LZqpuGr/s-l500.jpg' WHERE id = 124 AND url = 'https://www.ebay.com/itm/366592728516';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/BLAAAeSw87Vq6kSB/s-l500.jpg' WHERE id = 125 AND url = 'https://www.ebay.com/itm/198769214432';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/KKwAAeSw7mhrI-Nf/s-l500.jpg' WHERE id = 126 AND url = 'https://www.ebay.co.uk/itm/168933357967';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/28EAAeSwGBBpr8ip/s-l500.jpg' WHERE id = 127 AND url = 'https://www.ebay.com/itm/147654083813';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/Photoroom_20261211_143159.jpg?width=600' WHERE id = 128 AND url = 'https://sartorialistamsterdam.com/products/brioni-dark-blue-vintage-wool-flannel-pinstripe-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/Photoroom_20261216_130042.png?width=600' WHERE id = 129 AND url = 'https://sartorialistamsterdam.com/products/brioni-charcoal-vintage-wool-flannel-peak-lapel-suit';
UPDATE shop_finds SET photo_url = 'https://images.vestiairecollective.com/images/resized/w=500,q=75,f=auto,/produit/grey-wool-brioni-suit-74629266-1_2.jpg' WHERE id = 130 AND url = 'https://www.vestiairecollective.com/men-clothing/suits/brioni/grey-wool-brioni-suit-74629266.shtml';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/ABAF1F06-04DB-4530-84DA-57176BAC191B.png?width=600' WHERE id = 131 AND url = 'https://sartorialistamsterdam.com/products/canali-royal-blue-exclusive-super-160s-wool-birdseye-suit';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/06_00e4f_k9q6BFnHPCb8zStapcXHHLZ8/f800/17fd4d46.webp?s=9feaf96712758108db972e94b1871787adeb61c9' WHERE id = 132 AND url = 'https://www.vinted.it/items/11022802348';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/02_026a1_Cp755spyR5bTpqgabZ1Nk8kE/f800/3b3d41e6.webp?s=020ab3ea25836c3a483f7e58c3dbb6ccbab7f324' WHERE id = 133 AND url = 'https://www.vinted.it/items/9634916800';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/05_0079f_68NmsomtA8Q8Wv8fG5zpCEmQ/f800/f221a9ba.webp?s=57e6559b83f5217687e03838edd1dc8cdf7f4cf1' WHERE id = 134 AND url = 'https://www.vinted.com/items/10404299093';
UPDATE shop_finds SET photo_url = 'https://images.vestiairecollective.com/images/resized/w=500,q=75,f=auto,/produit/brown-wool-caruso-suit-74784685-3_3.jpg' WHERE id = 135 AND url = 'https://www.vestiairecollective.com/men-clothing/suits/caruso/brown-wool-caruso-suit-74784685.shtml';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/7ADF71E2-134E-4144-B889-F75F3F121A76.png?width=600' WHERE id = 136 AND url = 'https://sartorialistamsterdam.com/products/caruso-beige-yellow-pure-cotton-twill-summer-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/090A0820-D740-4DE9-8AB6-D853050B9072.jpg?width=600' WHERE id = 137 AND url = 'https://sartorialistamsterdam.com/products/caruso-royal-blue-wool-mohair-windowpane-suit';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/05_00f2f_r8aUngX33LhXdthk29CUWNha/f800/b6540c22.webp?s=9508dac9044078c9de8326d42ef53e337de7d784' WHERE id = 138 AND url = 'https://www.vinted.it/items/9405532758';
UPDATE shop_finds SET photo_url = 'https://images.vestiairecollective.com/images/resized/w=500,q=75,f=auto,/produit/grey-wool-cifonelli-suit-70887630-1_2.jpg' WHERE id = 139 AND url = 'https://www.vestiairecollective.com/men-clothing/suits/cifonelli/grey-wool-cifonelli-suit-70887630.shtml';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/FD3E1BCC-6202-440B-886D-F5A7A9EBD1BA.jpg?width=600' WHERE id = 140 AND url = 'https://sartorialistamsterdam.com/products/ermenegildo-zegna-royal-blue-wool-linen-silk-basket-weave-milano-easy-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/B4D297A6-F303-4681-98BE-F1513E3CC74A.png?width=600' WHERE id = 141 AND url = 'https://sartorialistamsterdam.com/products/ermenegildo-zegna-taupe-linen-wool-silk-crossover-puppytooth-milano-east-suit';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/I7sAAOSwRS9d~-Tx/s-l500.jpg' WHERE id = 142 AND url = 'https://www.ebay.fr/itm/164000992392';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/iO8AAeSwzbxrIYXN/s-l500.jpg' WHERE id = 143 AND url = 'https://www.ebay.com/itm/168929596868';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/AdAAAeSwS9FqvVjd/s-l500.jpg' WHERE id = 144 AND url = 'https://www.ebay.co.uk/itm/960091983418';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/05_013c7_3gzJc43A2F6cKz2oztMM9siT/f800/97e95cf4.webp?s=d4c01488d2415a65380d5a304515ee38fc52733d' WHERE id = 145 AND url = 'https://www.vinted.it/items/11130665584';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/01_01718_ffVmuJjKiE71SuZ4H7vAv4EG/f800/6b4d5e0f.webp?s=19004ca67a5a76b0dd081975731c5e6495382365' WHERE id = 146 AND url = 'https://www.vinted.it/items/11130604530';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/03_001d2_XcJBBMDx7MXohkEBeEtWmLpN/f800/77c6fd25.webp?s=0a3bea2a1e7db98c2940dd88ba37741cf178b77a' WHERE id = 147 AND url = 'https://www.vinted.it/items/11130706635';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/04_01fac_VHZrPoYZN6tfszywRNLb63Yk/f800/b0d15edd.webp?s=4793abd53b5461662b92050401221ecf4264cc90', photo_rotation = 180 WHERE id = 148 AND url = 'https://www.vinted.it/items/5675747534';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/3~QAAeSwLThq-i8C/s-l500.jpg' WHERE id = 149 AND url = 'https://www.ebay.co.uk/itm/198800206801';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/svkAAeSwT2hrBxlj/s-l500.jpg' WHERE id = 150 AND url = 'https://www.ebay.co.uk/itm/900121439663';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/6RIAAeSwlcJqVQVN/s-l500.jpg' WHERE id = 151 AND url = 'https://www.ebay.com/itm/377340106422';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/h0QAAeSw2l9q3Bfy/s-l500.jpg' WHERE id = 152 AND url = 'https://www.ebay.com/itm/237153562370';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/ExUAAOSwcv9eh497/s-l500.jpg' WHERE id = 153 AND url = 'https://www.ebay.com/itm/174239892247';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/3zcAAeSwZ19pCXvs/s-l500.jpg' WHERE id = 154 AND url = 'https://www.ebay.com/itm/136700771565';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/GQIAAeSw6RlqjyRq/s-l500.jpg' WHERE id = 155 AND url = 'https://www.ebay.com/itm/335155283986';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/auc-r-iwa/cabinet/item20261030/20081627-1.jpg' WHERE id = 156 AND url = 'https://item.rakuten.co.jp/auc-r-iwa/20081627/';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/coeurverre/cabinet/10777253/13759863/imgrc0118097245.jpg' WHERE id = 157 AND url = 'https://item.rakuten.co.jp/coeurverre/40msb1290/';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/COoAAeSwG8ZqvvOO/s-l500.jpg' WHERE id = 158 AND url = 'https://www.ebay.com/itm/158378158134';
UPDATE shop_finds SET photo_url = 'https://www.marrkt.com/cdn/shop/files/MKT-1126-26-CE-20-1.jpg?width=600' WHERE id = 159 AND url = 'https://www.marrkt.com/products/virgin-wool-blend-k-suit';
UPDATE shop_finds SET photo_url = 'https://www.marrkt.com/cdn/shop/files/MKT-0826-13-CE-6_1.jpg?width=600' WHERE id = 160 AND url = 'https://www.marrkt.com/products/k-suit-1';
UPDATE shop_finds SET photo_url = 'https://www.marrkt.com/cdn/shop/files/MKT-1225-1-JKEC-13_1.jpg?width=600' WHERE id = 161 AND url = 'https://www.marrkt.com/products/wool-blend-check-suit';
UPDATE shop_finds SET photo_url = 'https://www.marrkt.com/cdn/shop/files/MKT-1126-23-JK-17-1.jpg?width=600' WHERE id = 162 AND url = 'https://www.marrkt.com/products/brunico-super-150s-herringbone-wool-suit';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/ragtag/cabinet/item/42085/4208526n0000/4208526n0004_1.jpg' WHERE id = 163 AND url = 'https://item.rakuten.co.jp/ragtag/4208526n0004/';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/ragtag/cabinet/item/42085/4208524n0000/4208524n0007_1.jpg' WHERE id = 164 AND url = 'https://item.rakuten.co.jp/ragtag/4208524n0007/';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/ragtag/cabinet/item/42085/4208526a0000/4208526a0012_1.jpg' WHERE id = 165 AND url = 'https://item.rakuten.co.jp/ragtag/4208526a0012/';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/A97AB2E0-D50D-43B7-9E6D-DA4C3F5C59DA.png?width=600' WHERE id = 166 AND url = 'https://sartorialistamsterdam.com/products/canali-charcoal-super-150s-wool-twill-suit';
UPDATE shop_finds SET photo_url = 'https://www.marrkt.com/cdn/shop/files/MKT-0826-24-DB-11_1.jpg?width=600' WHERE id = 167 AND url = 'https://www.marrkt.com/products/wool-tuxedo-suit-2';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/3AF72605-E984-4778-961F-B028545414D1.png?width=600' WHERE id = 168 AND url = 'https://sartorialistamsterdam.com/products/canali-marine-blue-pink-super-150s-vintage-stripes-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/CCBCDD5B-5E94-4999-8226-828FFEE22793.png?width=600' WHERE id = 169 AND url = 'https://sartorialistamsterdam.com/products/canali-steel-blue-3-piece-super-150s-glenplaid-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/00F44AEA-3039-4F7B-BC67-CA45FE958A64.png?width=600' WHERE id = 170 AND url = 'https://sartorialistamsterdam.com/products/canali-black-super-180s-pencil-stripe-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/E01D310F-0264-4DFB-914D-17581E871C95.png?width=600' WHERE id = 171 AND url = 'https://sartorialistamsterdam.com/products/canali-navy-super-180s-pencil-stripe-business-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/A2538E6A-232E-49CC-8C2E-AA5E08E57B14.png?width=600' WHERE id = 172 AND url = 'https://sartorialistamsterdam.com/products/caruso-navy-light-blue-wool-windowpane-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/C57A93CC-6B82-46F0-8DA3-FC9EFFFF116E.jpg?width=600' WHERE id = 173 AND url = 'https://sartorialistamsterdam.com/products/caruso-grey-sharkskin-super-150s-quattroventi-suit-extra-trousers';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/D03518BF-2E5B-4C35-9597-BAB12AC80D3C.png?width=600' WHERE id = 174 AND url = 'https://sartorialistamsterdam.com/products/cesare-attolini-dark-grey-lightly-brushed-high-twist-wool-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/EB135057-C276-44BF-AEA5-7B15642C56D1.png?width=600' WHERE id = 175 AND url = 'https://sartorialistamsterdam.com/products/ermenegildo-zegna-dark-blue-wool-linen-twill-torino-suit';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/hzAAAeSwCRVq-ZMi/s-l500.jpg' WHERE id = 176 AND url = 'https://www.ebay.com/itm/237184183567';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/7HIAAeSw5o5p1UtI/s-l500.jpg' WHERE id = 177 AND url = 'https://www.ebay.com/itm/860213017869';
UPDATE shop_finds SET photo_url = 'https://www.marrkt.com/cdn/shop/files/MKT-0626-24-CH-5_1.jpg?width=600' WHERE id = 178 AND url = 'https://www.marrkt.com/products/wool-blend-check-suit-1';
UPDATE shop_finds SET photo_url = 'https://images.vestiairecollective.com/images/resized/w=500,q=75,f=auto,/produit/grey-wool-isaia-suit-74753628-1_2.jpg' WHERE id = 179 AND url = 'https://www.vestiairecollective.com/men-clothing/suits/isaia/grey-wool-isaia-suit-74753628.shtml';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/04_009db_H6JwA7DHoxwcZY5QptxSaVnV/f800/6cc7b14c.webp?s=4a87935c5b5776c9a2fe2cfc1f5395ba9f59dca2' WHERE id = 180 AND url = 'https://www.vinted.it/items/10291432903';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/04_02392_hspBL1JxXbUGAf16t8rHWKPC/f800/e17a1ab7.webp?s=a6cc44f18454aaf9e940a7d043a03ca04589da33' WHERE id = 181 AND url = 'https://www.vinted.it/items/9162654739';
UPDATE shop_finds SET photo_url = 'https://item-shopping.c.yimg.jp/i/n/vectorpremium_201-802604020953_i_20260417154418' WHERE id = 182 AND url = 'https://item.rakuten.co.jp/auc-vector/201-802604020953/';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/bksAAOSwOexm-IIg/s-l500.jpg' WHERE id = 183 AND url = 'https://www.ebay.com/itm/287551549165';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/JtMAAeSwHJBq~jeh/s-l500.jpg' WHERE id = 184 AND url = 'https://www.ebay.com/itm/168871855742';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/0DB4D1AC-2624-4617-8A4E-EEAB29A15B9A.png?width=600' WHERE id = 185 AND url = 'https://sartorialistamsterdam.com/products/kiton-dark-grey-super-180s-blanc-blu-pinstripe-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/4821BB27-B8A3-4926-9200-6F9E59964A4A.png?width=600' WHERE id = 186 AND url = 'https://sartorialistamsterdam.com/products/kiton-grey-fine-wool-sharkskin-neapolitan-suit';
UPDATE shop_finds SET photo_url = 'https://sartorialistamsterdam.com/cdn/shop/files/Photoroom_20261103_090338.jpg?width=600' WHERE id = 187 AND url = 'https://sartorialistamsterdam.com/products/kiton-navy-3-piece-vintage-wool-flannel-chalkstripe-suit';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/02_01d82_hGDzKTvvHYvy9GkdLYdLTYBZ/f800/af01c680.webp?s=a93b3f8f4987ab78b019d51187e1a6e19c8589ed' WHERE id = 188 AND url = 'https://www.vinted.it/items/10622218919';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/04_008c8_afUsqAkhGC5ksM29CrqwtbxS/f800/ec025b54.webp?s=0b0b79ca570fdfe789ae91b2d79f6f3a0e5fb567' WHERE id = 189 AND url = 'https://www.vinted.it/items/5639663297';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/05_01f3d_6JttqLY1qdK8KcEqpLbWnX1E/f800/df1029f9.webp?s=fdaed2a953fff78ecac10570fdd5cc752cec9536' WHERE id = 190 AND url = 'https://www.vinted.it/items/8838261227';
UPDATE shop_finds SET photo_url = 'https://images1.vinted.net/t/01_007f1_3QEtaNWv7swY5tc6ZdEVdmKr/f800/e7bfa671.webp?s=3ae663daa9e4ab4f562b7b673793f5807677d815' WHERE id = 191 AND url = 'https://www.vinted.it/items/8289589478';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/auc-r-iwa/cabinet/item20261202/20083933-1.jpg' WHERE id = 192 AND url = 'https://item.rakuten.co.jp/auc-r-iwa/20083933/';
UPDATE shop_finds SET photo_url = 'https://www.marrkt.com/cdn/shop/files/MKT-1025-17-SI-10-1.jpg?width=600' WHERE id = 193 AND url = 'https://www.marrkt.com/products/single-breasted-cotton-suit-1';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/jumblestore/cabinet/52948/2347110052948-01.jpg' WHERE id = 194 AND url = 'https://item.rakuten.co.jp/jumblestore/2347110052948/';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/jumblestore/cabinet/52870/2347110052870-01.jpg' WHERE id = 195 AND url = 'https://item.rakuten.co.jp/jumblestore/2347110052870/';
UPDATE shop_finds SET photo_url = 'https://shop.r10s.jp/thumbs-up/cabinet/item20250118/a/su0028-001.jpg' WHERE id = 196 AND url = 'https://item.rakuten.co.jp/thumbs-up/su0028/';
UPDATE shop_finds SET photo_url = 'https://www.marrkt.com/cdn/shop/files/MKT-1126-29-AJ-29-1.jpg?width=600' WHERE id = 197 AND url = 'https://www.marrkt.com/products/vintage-70s-bespoke-db-pinstripe-suit';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/zH0AAOSwp-JmwJBx/s-l500.jpg' WHERE id = 205 AND url = 'https://www.ebay.co.uk/itm/176958454059';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/ZckAAeSwguFqqIY5/s-l500.jpg' WHERE id = 216 AND url = 'https://www.ebay.com/itm/287643976499';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/Tw0AAOSwKMJh3ddO/s-l500.jpg' WHERE id = 229 AND url = 'https://www.ebay.com/itm/156127965125';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/yUwAAOSwglBm0u~s/s-l500.jpg' WHERE id = 257 AND url = 'https://www.ebay.co.uk/itm/116310208576';
UPDATE shop_finds SET photo_url = 'https://i.ebayimg.com/images/g/3JkAAeSwB3Fp5Slz/s-l500.jpg' WHERE id = 280 AND url = 'https://www.ebay.com/itm/128204677486';

-- Inside-leg review, 19 December 2026. Flat waist / inseam / outseam in cm.
-- 33 inches converts to 83.82 cm; preserve ~ estimates and both conflicting
-- values (vs). A dash leaves the measurement open. Do not add spare hem.
UPDATE shop_finds SET
  notes = 'Vestimenta ticket in Vinted photo 2: 42, Tg prod 52, Statura Lun. Photos 9–15 show the matching trousers. The tape in photo 18 reaches around 20–21 inches; recheck both widths. The eBay and Vestiaire offers share measurements and details. Borgonuovo 21 and Vestimenta support roughly 1983–2005, not a precise year. Vinted and eBay both state 33 in inseam and 45 in outseam.',
  trousers_cm = '45.7 / 83.82 / 114.3'
WHERE id = 5 AND url = 'https://www.vinted.com/items/11227770926';
UPDATE shop_finds SET
  notes = 'Photo 7: 52, drop 7L. Back from bottom of collar. W34; detail gives 32.75 in inseam, item field says 32. Check shoulder width. The description flags shorter sleeves and a narrow waist.',
  trousers_cm = '~43.2 / 83.2 vs 81.3 / —'
WHERE id = 87 AND url = 'https://www.ebay.com/itm/940159156455';
UPDATE shop_finds SET
  notes = 'Photo 8: 52, drop 7, L. Two-piece; chest 22 in, jacket measured from bottom of neck. Seller reports 3 in of hem allowance. The finished inseam is 30 in. Reserve is unverified.'
WHERE id = 91 AND url = 'https://www.ebay.com/itm/940124930924';
UPDATE shop_finds SET
  jacket_cm = '~80 / ~51 / ~58.5 / ~62',
  notes = 'Jacket and trouser tickets in photos 8 and 18; Canali is the maker. Seller also uses XL. German description gives approximate Schrittlänge 84 cm. Same photos on eBay 237207865877: 33 in item field, 84 cm / 33.1 in in detail. Check yellowing by zip and on pocket lining. Check the length origin.',
  trousers_cm = '~45 / ~84 / ~112',
  links = '[{"label":"Same photos · USD 489","url":"https://www.ebay.com/itm/237207865877"}]'
WHERE id = 102 AND url = 'https://www.ebay.com/itm/407410988049';
UPDATE shop_finds SET
  notes = 'Double-breasted jacket and trousers pictured. Title says 42S, item details say Regular. W32 × 28 by title; length unresolved. Description gives 28.5 in inseam, versus 28 in the title.',
  trousers_cm = '40.6 / 72.4 vs 71.1 / —'
WHERE id = 107 AND url = 'https://www.ebay.com/itm/940009714093';
UPDATE shop_finds SET
  notes = 'Two pieces. The jacket measures just 73 cm from back of neck. Seller lists 5 cm of extra trouser length. Inseam 31.5 in / 80 cm in description versus 31 in item field.',
  trousers_cm = '45.5 / 80 vs 78.7 / 106'
WHERE id = 110 AND url = 'https://www.ebay.com/itm/128241017280';
UPDATE shop_finds SET
  notes = 'Photos 12 and 16: matching 52/7L tickets, despite Regular field. Photos 10–11 show the inside leg ending around 84 cm. Tape reading only; check origin and endpoint. Seller W32. Stained trouser lining; check possible hole in photo 14.'
WHERE id = 114 AND url = 'https://www.ebay.com/itm/127424711677';
UPDATE shop_finds SET
  notes = 'Photos 6–7: 42L / 52L. Two pieces pictured. Back ruler appears near 30 in; verify length below collar. Seller identifies the second trouser ruler as inside leg. Around 31.4 in; origin unconfirmed.',
  trousers_cm = '45.7 / ~79.8 / —'
WHERE id = 117 AND url = 'https://www.ebay.co.uk/itm/227505539368';
UPDATE shop_finds SET
  notes = 'Photo 12: 52/8L. Jacket back 32 in; two-piece with long sleeves. Seller describes excellent used condition. Inseam 31.75 in in description versus 32 in item field. Check the length origin.',
  trousers_cm = '43.2 / 80.6 vs 81.3 / —'
WHERE id = 119 AND url = 'https://www.ebay.com/itm/264200280930';
UPDATE shop_finds SET
  notes = 'Photos 4–5: Richard James Mayfair 42L, 84% wool, 16% mohair. Matching trousers, W36. Ruler origins unclear. Second trouser ruler shows about 30 in; seller identifies it as the inside leg.',
  trousers_cm = '45.7 / ~76.2 / —'
WHERE id = 120 AND url = 'https://www.ebay.co.uk/itm/227614329775';
UPDATE shop_finds SET
  jacket_cm = '— / 49 / — / 69',
  notes = 'Photo 4: 52/6R. Both pieces pictured. Seller states Innenbeinlänge 81 cm and Taille 96 cm; confirm waistband. Small holes on front and leg.',
  trousers_cm = '~48 / 81 / —',
  offer = 'Resale set · small holes · photographed size'
WHERE id = 124 AND url = 'https://www.ebay.com/itm/366592728516';
UPDATE shop_finds SET
  jacket_cm = '~77.5 / ~45 / ~55 / ~65.5',
  notes = 'Photo 8 shows 52/6R. Matching trousers and jacket pictured. Back measured below collar; seller marks the measurements approximate, including 86.5 cm from the crotch.',
  trousers_cm = '~44 / ~86.5 / ~110.5'
WHERE id = 125 AND url = 'https://www.ebay.com/itm/198769214432';
UPDATE shop_finds SET
  notes = 'Photo 11 shows 52. Long in title versus Regular in the item fields; compare the 77.5 cm back. Waistband and belt-loop wear. Inside leg 33.5 in in the description versus 34 in in the item field. Check the length origin.',
  trousers_cm = '43.2 / 85.1 vs 86.4 / —'
WHERE id = 126 AND url = 'https://www.ebay.co.uk/itm/168933357967';
UPDATE shop_finds SET
  notes = 'Good. Photo 4: 52/8R. Matching trousers described as 50. Altered; wear and a flaw near the belt, see photo 8. Tape estimates only. Photo 11: inside tape ends near 73–74 cm. Verify the starting point.',
  trousers_cm = '~45 / ~73.5 / —'
WHERE id = 145 AND url = 'https://www.vinted.it/items/11130665584';
UPDATE shop_finds SET
  notes = 'Good. Photo 4: 52/8R. Matching trousers tagged 50 per seller. Altered; tape estimates only. Two small holes in jacket back, see photos 7–8. Private sale. The tape ends around 76 cm in a cropped view; its origin is outside the frame. Inside leg unconfirmed.'
WHERE id = 146 AND url = 'https://www.vinted.it/items/11130604530';
UPDATE shop_finds SET
  notes = 'Very good with wear. Photo 4 confirms 52 R. Handwritten drop looks like 8, seller says 6; confirm. Matching trousers. Tape estimates only. Photo 12: inside tape around 76 cm. Verify the angled hem and tape origin.',
  trousers_cm = '~46 / ~76 / —'
WHERE id = 147 AND url = 'https://www.vinted.it/items/11130706635';
UPDATE shop_finds SET
  jacket_cm = '— / ~49 / — / —',
  notes = 'Very good. Photo 5 shows 52. Photo 4: Kiton, 75% wool and 25% cashmere. Matching trouser waistband in photo 8. Price and Buy now rechecked. Photos 12 and 15–16: approximate flat waist and shoulders measured across the front. Tapes across the leg show widths only. No measured inseam.',
  trousers_cm = '~45 / — / —'
WHERE id = 148 AND url = 'https://www.vinted.it/items/5675747534';
UPDATE shop_finds SET
  jacket_cm = '77 / 47 / 57 / 68',
  notes = 'Photo 11: Stile Latino Napoli, TG 52, drop 8R. Hand stitched for Braun Hamburg. Both pieces pictured. German description: Schrittlänge 87 cm, total 114 cm. Check the length origin.',
  trousers_cm = '44 / 87 / 114'
WHERE id = 151 AND url = 'https://www.ebay.com/itm/377340106422';
UPDATE shop_finds SET
  notes = 'Belvest for Vero Uomo. Pleated trousers pictured. Very wide shoulders and long sleeves; seller reports no spare cuff length. Back from bottom of collar. Seller gives W36, 32 in inseam and 44 in outseam.',
  trousers_cm = '45.7 / 81.3 / 111.8'
WHERE id = 153 AND url = 'https://www.ebay.com/itm/174239892247';
UPDATE shop_finds SET
  notes = 'Photos 13–14: Cesare Attolini for Eddy Monetti. Pleated trousers, three-button jacket. Excellent per seller. Title says 32 in inseam; description and item field 33 in. No tape photo resolves this. Back below collar.',
  trousers_cm = '45.7 / 81.28 vs 83.82 / —'
WHERE id = 155 AND url = 'https://www.ebay.com/itm/335155283986';
UPDATE shop_finds SET
  notes = 'Photo 11 shows H. Huntsman & Sons and Louis Boston. Seller dates to the 1980s. Well-worn trousers with a crotch hole; repair essential. Seller estimates W34 × 29.',
  trousers_cm = '~43.2 / ~73.7 / —'
WHERE id = 177 AND url = 'https://www.ebay.com/itm/860213017869';
UPDATE shop_finds SET
  notes = 'Very good. Seller says 52 and calls it bespoke. Handwritten ticket in photo 3 is partly legible; verify final digit and whether the size is an estimate. Trousers pictured. Tape endpoints approximate; front length only. Buy now visible. Photos 11–12 show overall trouser length and 17 shows rise; none establishes the inside leg.'
WHERE id = 190 AND url = 'https://www.vinted.it/items/8838261227';
UPDATE shop_finds SET
  notes = 'Photo 7 shows the dated maker ticket. Both pieces pictured. Shop reports marks and wear. The sleeve is armpit to cuff; ask for shoulder to cuff. Marrkt specifies 33.0 in inside leg. Underarm to cuff: 54.6 cm. Back from collar seam.',
  trousers_cm = '44.5 / 83.82 / —',
  checked_on = '2026-12-19'
WHERE id = 197 AND url = 'https://www.marrkt.com/products/vintage-70s-bespoke-db-pinstripe-suit';
UPDATE shop_finds SET
  notes = 'A. Caraceni bespoke, one covered button. Shoulder to hem 73 cm, not a centre-back measurement. Short cut. Seller gives 74 cm / 29.1 in inside leg.',
  trousers_cm = '46 / 74 / 98'
WHERE id = 209 AND url = 'https://www.ebay.com/itm/137938760618';
UPDATE shop_finds SET
  notes = 'A. Caraceni bespoke. Shoulder to hem 73 cm. Same reported waist and total length as the black suit. No independent inseam confirmed.'
WHERE id = 210 AND url = 'https://www.ebay.com/itm/137938637553';
UPDATE shop_finds SET
  notes = 'Item field Long. Length measured from centre of back collar. One underarm repaired and loose stitching at the other; wide waistband. Seller says approximately 33 in; no exact inseam. Check the length origin.',
  trousers_cm = '~48.3 / ~83.8 / —'
WHERE id = 216 AND url = 'https://www.ebay.com/itm/287643976499';
UPDATE shop_finds SET
  notes = 'Back measured below collar. Approximately W34 × 33 trousers, spare fabric reported. A long measurement alone does not establish a Long ticket.',
  trousers_cm = '~43.2 / ~83.8 / —'
WHERE id = 229 AND url = 'https://www.ebay.com/itm/156127965125';
UPDATE shop_finds SET
  notes = 'Listed in the new-with-defects category. Photo 3 shows Vergallo Varese. Dark marks or damage at the shoulder in photo 7. Confirm age, damage and sleeve origin. Seller specifies 33 in inside length.',
  trousers_cm = '43.2 / 83.82 / —'
WHERE id = 257 AND url = 'https://www.ebay.co.uk/itm/116310208576';
UPDATE shop_finds SET
  price_cents = 37000,
  size_evidence = 'Ticket 54R · advertised 42 in chest',
  name = 'Armani Collezioni · black pinstripe · DB',
  jacket_cm = '~77.5 / ~47 / ~55.9 / ~66',
  trousers_cm = '~43.2 / ~78.7 / —',
  notes = 'Label reads Armani Collezioni, ticket 54/R. Seller says 1990s and a 42-inch fit. Approximate 31 in inseam, jacket measured below collar. No secure date.',
  photo_url = 'https://images1.vinted.net/t/02_0098f_SqM4tFvK63NXCw2QiMQLo59U/f800/8cf9942c.webp?s=a3ceaf0bbf4eeceb44edb463825402c660be2b1e',
  checked_on = '2026-12-19'
WHERE id = 11 AND url = 'https://www.vinted.co.uk/items/11130021665';
UPDATE shop_finds SET
  notes = 'The title says double-breasted but photo 4 shows a single row of buttons. Emporio Armani label and TG 52 ticket in photos 1–2 despite the 40R selection. No trouser evidence or inside leg.',
  photo_url = 'https://images1.vinted.net/t/04_01873_ZjHC8vgQ5cKRLxJ1axL5gkB8/f800/485e1556.webp?s=ca6de570e51ff669a5d5f02643edba85714f78e6',
  checked_on = '2026-12-19'
WHERE id = 60 AND url = 'https://www.vinted.co.uk/items/6579281358-armani-double-breasted-grey-pinstripe-suit';

-- Ten more complete suits, a size estimate and a separate Armani comparison.
INSERT INTO shop_finds (id, maker_id, market, category, status, name, url, currency, price_cents, size_evidence, jacket_cm, trousers_cm, offer, notes, links, checked_on, photo_url) VALUES
  (308, 'brioni', 'US', 'single', 'listed', 'Brioni · Nomentano green glen plaid for Wilkes Bashford · SB', 'https://www.ebay.com/itm/137982888423', 'USD', 59500,
    'Ticket 42L', '86.4 / 47 / 53.3 / 63.5', '43.2 / 83.82 / —', 'Resale set · pre-owned · photographed size',
    'Photo 8 reads Nomentano 42 L. Cuffed matching trousers in photos 13–18. Seller measures 17 in flat waist and 33 in inseam. Check the origin of the 34 in jacket length and inspect condition.', '[]', '2026-12-19', 'https://i.ebayimg.com/images/g/KVQAAeSwzexrEPdZ/s-l500.jpg'),
  (309, 'zegna', 'US', 'single', 'listed', 'Ermenegildo Zegna · navy stripe High Performance Micronsphere · SB', 'https://www.ebay.com/itm/253228564862', 'USD', 29999,
    'Ticket 52L', '81.3 / 47.6 / 54.6 / 66', '41.9 / 83.82 / —', 'Resale set · missing button · photographed size',
    'Photo 9 reads 52 L. Jacket measured below collar. Seller measures W33 and 33 in inseam, with 1.5 in reserve. Missing left rear trouser pocket button.', '[]', '2026-12-19', 'https://i.ebayimg.com/images/g/kd8AAOSwDkVZ8r~p/s-l500.jpg'),
  (310, 'caruso', 'US', 'single', 'listed', 'Caruso · Raffaele Caruso Superfine 150s · SB', 'https://www.ebay.com/itm/376653890406', 'USD', 11000,
    'Ticket 52R', '77.7 / 47.2 / 55.9 / 67.1', '43.7 / 83.82 / 109', 'Resale set · stains and pocket flaw · photographed size',
    'Photo 16: 52/7R. Photos 22–23 give measurements: inside leg explicitly 33 in (rounded to 83.8 cm), total given as 109 cm and 43.2 in. Check the total and short jacket. Trouser and sleeve lining stains, flaw by trouser pocket in photo 19. Check the length origin.', '[]', '2026-12-19', 'https://i.ebayimg.com/images/g/rqkAAeSwbGRo~4c4/s-l500.jpg'),
  (311, 'canali', 'US', 'single', 'listed', 'Canali · light brown textured wool, Blue Label · SB', 'https://www.ebay.com/itm/960136469639', 'USD', 28025,
    'Ticket 52L', '83.8 / 48.3 / 57.2 / 67.3', '45.7 / 83.82 / —', 'Resale set · pocket pull · photographed size',
    'Photo 22 reads 52/7L. Back from bottom of collar. Seller measures W36, 33 in inseam plus 2 in possible let-down. Small pull at rear pocket seam.', '[]', '2026-12-19', 'https://i.ebayimg.com/images/g/AEYAAeSwePlqGtkq/s-l500.jpg'),
  (312, 'zegna', 'US', 'single', 'listed', 'Ermenegildo Zegna · black wool with maroon pinstripes for Louis Boston · SB', 'https://www.ebay.com/itm/116980092421', 'USD', 14500,
    'Seller 42L', '83.8 / 47.6 / 57.2 / 66', '43.2 / 83.82 / —', 'Resale set · pre-owned',
    'Photo 20 shows Ermenegildo Zegna for Louis Boston. Seller 52 Long / 42 Long. Length includes collar. Seller measures W34 and 33 in inseam with 1.25 in cuffs. Confirm the jacket ticket.', '[]', '2026-12-19', 'https://i.ebayimg.com/images/g/HFgAAeSwa1JpZUme/s-l500.jpg'),
  (313, 'zegna', 'US', 'single', 'listed', 'Ermenegildo Zegna · blue Tindari check, three buttons · SB', 'https://www.ebay.com/itm/264289454522', 'USD', 22499,
    'Ticket 52L', '84.5 / 51.4 / 57.2 / 65.4', '43.2 / 83.82 / —', 'Resale set · sheen and cuff wear · photographed size',
    'Photo 8 enlarged: drop 7, L, size 52. Jacket measured below collar. W34; seller gives 33 in inseam with cuffs. Sheen near buttonholes and on trousers, minor cuff wear.', '[]', '2026-12-19', 'https://i.ebayimg.com/images/g/mcAAAOSwJihcuRAD/s-l500.jpg'),
  (314, 'canali', 'US', 'single', 'listed', 'Canali · charcoal pinstripe, Exclusive Collection · SB', 'https://www.ebay.com/itm/253377689418', 'USD', 29999,
    'Ticket 52L', '83.8 / 49.5 / 57.2 / 66.7', '44.5 / 83.82 / —', 'Resale set · pre-owned · photographed size',
    'Photo 8: 52/7L. Three-button jacket, back measured below collar. W35; seller gives 33 in inseam. Condition rated 8.5+/10 by seller.', '[]', '2026-12-19', 'https://i.ebayimg.com/images/g/VccAAOSwi4laYUlk/s-l500.jpg'),
  (315, 'zegna', 'GB', 'single', 'listed', 'Ermenegildo Zegna · Barneys New York pinstripe, Super 100s · SB', 'https://www.ebay.co.uk/itm/387379357156', 'GBP', 13590,
    'Seller 42L', '88.9 / 50.8 / 53.3 / 66', '43.2 / 83.82 / —', 'Resale set · pre-owned',
    'Photos 2–3 show Ermenegildo Zegna and the cloth label. No readable size in photo 8. Title gives 42L; collar to hem 35 in. Seller specifies W34 and 33 in inseam.', '[]', '2026-12-19', 'https://i.ebayimg.com/images/g/Cp4AAOSw2bVm4d-L/s-l500.jpg'),
  (316, 'isaia', 'US', 'single', 'listed', 'Isaia · dark grey 80% wool and 20% silk for Neiman Marcus · SB', 'https://www.vinted.com/items/11188235397', 'USD', 32500,
    'Ticket 52 · verify length', '85.1 / 48.3 / — / 66', '45.7 / 76.2 / 106.7', 'Resale set · very good · photographed size',
    'Very good. Photo 4 shows 52; drop appears to read 8L but the listing says 42R. Confirm suffix. Matching trousers in photo 5. Seller gives W36 and 30 in inseam.', '[]', '2026-12-19', 'https://images1.vinted.net/t/06_023e9_3bEqixYpeGFJ52nzmz9HCyWJ/f800/23b17a28.webp?s=c5891affa1161fba789c515c0a87bd18d0568916'),
  (317, 'isaia', 'US', 'single', 'listed', 'Isaia · navy Super 100s pinstripe, Patrizio A. · SB', 'https://www.vinted.com/items/10380211378', 'USD', 33300,
    'Ticket 52R', '82 / 49 / 55 / 65', '44 / 85 / —', 'Resale set · very good · photographed size',
    'Very good. Jacket and trouser tags read 52/7R, cloth 39250/980. Matching trousers in opening collage. Seller measures 85 cm inside leg (33.5 in rounded); light trouser wrinkles. Check the length origin.', '[]', '2026-12-19', 'https://images1.vinted.net/t/05_00069_Q6Lg73QvAJtPPah3VPWpqvcd/f800/934d2173.webp?s=13a46fb29d44c20dfa8f36ad2601ab43c134b932'),
  (318, 'zegna', 'US', 'uncertain', 'listed', 'Ermenegildo Zegna · grey check, three buttons · SB', 'https://www.ebay.com/itm/254226095411', 'USD', 24999,
    'Estimated slim 42L', '84.5 / 48.9 / 54.6 / 67.3', '41.9 / 83.82 / —', 'Size estimate · neck lining hole',
    'Seller estimates slim 42L. Photo 9: folded ticket hides size. Back measured below collar. W33; seller gives 33 in inseam with cuffs. Working sleeve buttons. Description discloses a neck lining hole despite the shorter condition summary.', '[]', '2026-12-19', 'https://i.ebayimg.com/images/g/Af0AAOSwpXZc1MXh/s-l500.jpg'),
  (319, NULL, 'CA', 'uncertain', 'listed', 'Armani Collezioni · grey Su Misura, working cuffs · SB', 'https://www.ebay.com/itm/236779368629', 'CAD', 32500,
    'Estimated 42L', NULL, '~47 / ~83.8 / —', 'Size estimate · lining wear',
    'Bespoke per seller, measures closer to 42L and W37 × 33. Photo 18 shows two tapes with unclear starting points. Treat the inseam as approximate. Inner pocket snag, loose lining stitches and yellowing on trouser lining. Material ticket missing.', '[]', '2026-12-19', 'https://i.ebayimg.com/images/g/95QAAeSwSx9p7Tri/s-l500.jpg');

-- Vaud: one record per organisation, with branches and public shop numbers.
UPDATE shops SET
  notes = 'Flon, Garage n°12, Rue des Côtes-de-Montbenon 14 (021 313 40 74); Rue des Terreaux 12 (021 311 69 88). Of 54 online blazer and suit listings, only Zara M/48 at CHF 29.50 was labelled a complete suit. Giorgio Armani L/50 at CHF 69 is a jacket. Branch stock unconfirmed.',
  links = json_insert(links, '$[#]', json_object('label','Lausanne shops','url','https://ateapic.ch/boutiques-friperies-lausanne/'), '$[#]', json_object('label','Zara M/48, CHF 29.50','url','https://ateapic.ch/products/costume-homme-zara-noir-l-48/')),
  checked_on = '2026-12-19'
WHERE id = 3 AND url = 'https://ateapic.ch/blazers-et-costumes-homme/';
UPDATE shops SET
  notes = 'Rue de la Borde 55 and Rue Marterey 23, Lausanne. Mixed second-hand clothing sold by weight. The online search for costume returned only swimwear. Check the racks for menswear.',
  links = json_insert(links, '$[#]', json_object('label','Two Lausanne shops','url','https://www.kiloboutique.ch/')),
  checked_on = '2026-12-19'
WHERE id = 18 AND url = 'https://www.kiloboutique.ch/collections/vestes';
UPDATE shops SET
  notes = 'Flon: Rue des Côtes-de-Montbenon 1, Garage n°3. Tunnel: Rue du Tunnel 18, Lausanne. Mainly streetwear. The online search for costume returned two Yves Saint Laurent shirts.',
  links = json_insert(links, '$[#]', json_object('label','Lausanne branches','url','https://lafreeperie.com/')),
  checked_on = '2026-12-19'
WHERE id = 22 AND url = 'https://lafreeperie.com/en/collections/friperie-en-ligne';
UPDATE shops SET
  notes = 'Lausanne: Rue de la Borde 24 (021 646 74 74). Large mixed second-hand shop with clothing. No branch-level suit stock shown.',
  links = json_insert(links, '$[#]', json_object('label','Lausanne shop','url','https://www.brocki.ch/fr/filiales/lausanne/')),
  checked_on = '2026-12-19'
WHERE id = 39 AND url = 'https://www.brocki.ch/de/filialen/';
UPDATE shops SET
  location = 'Lausanne, Renens, Le Mont-sur-Lausanne, Morges and other towns · VD',
  notes = 'La Palud: Escaliers-du-Marché 9, Lausanne (021 312 96 16). Renens: Rue Neuve 10 (021 546 02 46). Morges: Rue de Lausanne 4 bis (021 801 51 41). These three close 22 Dec 2026 at 17:30 until 5 Jan. Blécherette: Chemin de la Tuilière 5, Le Mont (021 646 52 62), reopens 4 Jan at 13:00. Mixed clothing; suit stock unconfirmed.',
  checked_on = '2026-12-19'
WHERE id = 45 AND url = 'https://csp.ch/vaud/galetas-et-boutiques/';
UPDATE shops SET
  notes = 'Rue de la Tour 3, Lausanne (079 534 10 34). The city directory lists second-hand menswear here. Also offers alterations. No suit inventory published.',
  links = json_array(json_object('label','City directory','url','https://www.lausanne.ch/prestations/info-cite/c-boutiques-vetements-seconde-main/boutiques-vetements-et-accessoires-seconde-main.html')),
  checked_on = '2026-12-19'
WHERE id = 46 AND url = 'https://www.la-trame.ch/';
INSERT INTO shops (id, country, kind, priority, name, location, channel, focus, armani, url, notes, checked_on) VALUES
  (319, 'CH', 'resale', 2, 'Caritas Vaud', 'Lausanne · VD', 'Shop info', 'Second-hand menswear', 'Not seen',
   'https://caritas-regio.ch/fr/a-propos-de-caritas/vaud/boutiques',
   'Rue du Tunnel 9 (021 312 00 19) and Avenue de Morges 33 (021 661 34 80). Both list men’s clothing. Complete suits and sizes unconfirmed.', '2026-12-19'),
  (320, 'CH', 'resale', 2, 'Coinsidense', 'Cossonay-Ville · VD', 'Shop info', 'Second-hand and outlet menswear', 'Not seen',
   'https://www.coinsidense.ch/coin-des-hommes/',
   'Rue du Temple 1 (076 545 00 09), near Lausanne. Dedicated men’s section also carries outlet stock. Check for matching jackets and trousers.', '2026-12-19');
INSERT INTO shops (id, country, kind, priority, name, location, channel, focus, armani, url, notes, links, checked_on) VALUES
  (321, 'CH', 'resale', 1, 'Rue des Trends', 'Lausanne · VD', 'Shop', 'Designer menswear and suits', 'Not seen',
   'https://ruedestrends.com/collections/homme',
   'Avenue d’Echallens 48. A black pinstripe Spencer Hart x Palm Springs suit was listed for CHF 199 with shop pickup: 38R jacket and 32R trousers, top button needs reattaching. No inside leg given. Check branch availability before travelling.',
   '[{"label":"Spencer Hart suit · 38R","url":"https://ruedestrends.com/products/ensemble-2"},{"label":"Address and hours","url":"https://ruedestrends.com/"}]', '2026-12-19');
