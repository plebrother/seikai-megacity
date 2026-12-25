// What is written on every sign: one row per atlas slot, in slot order. Pure data, safe to import anywhere.
// All names are invented. Row format: layout|name|secondary text|extra text|icon,icon|palette|font|options
// (layouts: signs-boards.js, signs-blades.js, signs-plates.js; icons: signs-icons.js; palettes and fonts: signs-draw.js)
const rows = (s) =>
  s
    .trim()
    .split('\n')
    .map((l) => {
      const [layout, n, sub, e, i, pal, f, o] = l.trim().split('|');
      return { layout, n, s: sub || '', e: e || '', i: (i || 'star').split(','), pal, f: f || 'hei', o: o || '' };
    });

/** Slot ranges by use: [kind, first, last]. Pick with `first + rng.i(0, last - first)`. */
export const SIGN_GROUPS = {
  shop: ['h', 0, 39],
  food: ['h', 40, 59],
  office: ['h', 60, 79],
  fun: ['h', 80, 95],
  oldtown: ['h', 96, 111],
  industry: ['h', 112, 127],
  vFun: ['v', 0, 31],
  vNeon: ['v', 32, 55],
  vOffice: ['v', 56, 75],
  vOldtown: ['v', 76, 95],
  logo: ['s', 0, 31],
};
/** Slots of particular trades, for buildings that know what they sell. */
export const SIGN_TRADES = {
  cafe: ['h', [3, 9, 22, 34]],
  bakery: ['h', [2, 17, 28]],
  books: ['h', [1, 12]],
  flowers: ['h', [8]],
  pharmacy: ['h', [10, 31]],
  department: ['h', [6]],
  electronics: ['h', [7, 21]],
  grocery: ['h', [11, 19, 27]],
  clothes: ['h', [13, 25, 33]],
  bicycle: ['h', [16]],
  barber: ['h', [14]],
  convenience: ['h', [20, 36]],
  ramen: ['h', [40, 48]],
  sushi: ['h', [41, 53]],
  izakaya: ['h', [42, 47, 55]],
  hotpot: ['h', [44]],
  clinic: ['h', [60, 61, 67, 73]],
  school: ['h', [62, 69, 75]],
  bank: ['h', [63, 71]],
  cinema: ['h', [81]],
  karaoke: ['h', [80, 88]],
  arcade: ['h', [82, 91]],
  bathhouse: ['h', [100]],
  hotel: ['h', [76]],
  garage: ['h', [115, 123]],
  warehouse: ['h', [112, 114, 120]],
  parking: ['s', [0, 1]],
  pharmacyPlate: ['s', [2, 3]],
  conveniencePlate: ['s', [4, 5, 6]],
  cafePlate: ['s', [7, 8]],
};

export const SIGN_ROWS = {
  h: rows(`
band|霁海堂|文具 · 手账 · 礼品||pencil|blue|hei
split|樱花书店|SAKURA BOOKS||book|rose|song
awning|麦田面包|MUGITA BAKERY||bread,bread|cream|hu
circles|月光咖啡|MOONLIGHT COFFEE||moon|navy|you
frame|澄川茶房|Sumikawa Tea Room||teapot,leaf|forest|song
chips|糖果星球|CANDY PLANET||candy|pink|hu
corp|银汐百货|GINSHIO DEPARTMENT STORE||gem|white|song
burst|橘子电器|全店特卖|0120-48-2048|bolt|tomato|hei
awning|千樱花店|flowers & green||flower,leaf|mint|you
latin|海边咖啡 · 自家烘焙|Café UMI||cup|sky|ser
corp|青空药局|AOZORA PHARMACY||cross|whitegreen|hei|k
menu|八百鲜果|产地直送|蜜柑=98,樱桃=280,葡萄=168|cherry|lemon|hu
seal|文坂古书|旧书 · 地图 · 版画||book|ivory|xing
latin|日和洋服店|HIYORI||dress|blush|lat
stripe|阿松理发|剪 · 染 · 烫|03-5520-1187|scissors|whitered|hei
bubble|小熊玩具|今天也要玩耍!||dog|yellow|hu
band|风行自行车|BIKES & REPAIR||bike|green|hei|r
check|三角烘焙坊|fresh every morning||cake,bread|tomato|hu
split|镜屋眼镜|KAGAMIYA OPTICAL||glasses|teal|hei|r
pics|绿篮子超市|新鲜 · 便宜 · 每一天||orange,milk,bread|grass|hei
panel3|海鸥便利|饭团 咖啡 日用品|24h 营业|gull|blue|hei
dotmatrix|电气堂|PC / PARTS / CAMERA||chip|night|hei
ribbon|云朵甜品|SOFT CREAM & PARFAIT||icecream|sky|hu
scene|灯台杂货|HARBOR GOODS||anchor|cobalt|you
wave|海虹生活馆|everything for the house||lamp|sky|hei
frame|白庭洋服|Made to measure||shirt|ivory|song|u
pop|喵喵宠物|CATS DOGS BIRDS||cat|orange|hu
stripe|泊岛鲜鱼|当日水扬|03-7714-0326|fish|cobalt|wei|r
circles|三日月蛋糕|CRESCENT CAKES||cake|rose|you
ticket|南风旅行社|SOUTH WIND TRAVEL|No.0726|plane|mint|hei
pics|彩桥乐器|吉他 · 钢琴 · 教室||guitar,note|violet|hei|r
panel3|杏林大药房|处方 · 保健 · 美妆|9-22 每日|pill|whitegreen|hei
wood|木之家具|KINO FURNITURE||sofa|woodl|you|k
latin|糸屋手作布艺|ito-ito||button|lilac|rnd|k
corner|转角咖啡|COFFEE STAND||cup|coffee|hei
band|亮晶晶洗衣|COIN LAUNDRY 24||washer|teal|hu|k
stripe|星星便利店|热咖啡 · 便当 · 缴费|OPEN 24 HOURS|star|green|hei
burst|百元市集|全部一百|TAX +8|coin|mango|hu
split|时雨钟表|SHIGURE WATCH||clock|navy|song|r
bubble|兔子手机|维修只要三十分钟||phone,rabbit|violet|hei
burst|小熊拉面|浓汤现熬|AM11-深夜|ramen|red|hei
seal|龟泽寿司|江前握寿司 · 创业六十年||fish|ivory|xing
lanterns|风铃居酒屋|||lantern|crimson|li
menu|丸子食堂|家常定食|咖喱=680,炸鸡=750,荞麦=520|rice|cream|hei
scene|山城火锅|HOT POT||pot|tomato|hu
circles|蟹将军|CRAB & SEAFOOD||crab|crimson|wei
pics|水晶饺子馆|现包 · 现煎 · 现煮||dumpling,steamer|mango|hei
wood|鹤屋酒场|本日有鲜鱼与好酒||sake|woodd|xing
panel3|阿福面馆|牛肉面 · 云吞面|24h 营业|cow|red|kai
frame|白帆西餐厅|Ristorante Shirofune||wine,wine|wine|song
chips|章鱼小丸|TAKO TAKO TAKO||octopus|tomato|hu
check|流星汉堡|burger, fries and shakes||star,milk|yellow|hu
ribbon|咖喱大王|CURRY KING SINCE 1983||crown,pepper|mango|hei
wave|海之膳|SUSHI & SASHIMI||sushi|teal|wei
split|鸡乐炸鸡|CRISPY CHICKEN||chicken|orange|hu
lanterns|串烧横丁|||skewer|rust|wei
way|空中花园餐厅|景观 · 午市套餐|7F|leaf|forest|hei
pop|冰果室|MANGO ICE & JUICE||orange|sky|hu
scroll|竹影素食|清淡蔬食 · 手工豆腐||bamboo|cream|kai
bulbs|夜航小馆|BAR & KITCHEN||beer,moon|navy|hei
corp|松野诊所|MATSUNO CLINIC||cross|white|hei
band|微笑牙科|SMILE DENTAL||tooth|sky|you
frame|霁海语言学院|Seikai Language Institute||globe,cap|cobalt|song
corp|潮银行|USHIO BANK||wave|teal|song|k
split|正和法律事务所|SEIWA LAW OFFICE||scale|grey|song
stripe|安居不动产|买 · 卖 · 租赁|03-6420-5531|house|orange|hei
panel3|北辰会计|税务 · 记账 · 咨询|3F 受付|abacus|steel|hei
corp|明眸眼科|EYE CARE CENTER||eye|whitegreen|hei
latin|辰星科技股份有限公司|TATSUBOSHI||chip|white|lat
band|向日葵补习塾|小学 · 初中 · 高中||cap|yellow|hei|r
way|云端共享办公|CO-WORKING SPACE|5F|cloud|blue|hei
frame|霁海信用金库|Seikai Credit Union||coin,coin|forest|song|u
corp|远洋海运集团|ENYO MARINE GROUP||ship|cobalt|hei
wave|青叶儿科|AOBA KIDS CLINIC||leaf,heart|mint|hu
split|未来设计室|STUDIO MIRAI||palette|rose|you|r
circles|画室蓝|ART CLASS||brush|blue|you
scene|海景商务旅馆|BAY VIEW HOTEL||bed|navy|hei|k
panel3|日月针灸院|推拿 · 整骨 · 针灸|予约 优先|sun|ivory|kai
latin|港区数据中心|HARBOR DATA||chart|steel|lat|k
ticket|保险咨询窗口|FREE CONSULTATION|无料相谈|umbrella|white|hei
neon|星海歌厅|KARAOKE 200 ROOMS||mic|ink|hu
film|星渡影城|HOSHIWATARI CINEMA 8||film|crimson|hei
pixel|像素天堂|GAME CENTER||invader|plum|black
equal|回声现场|LIVE HOUSE ECHO||guitar|ink|hei
bulbs|坂谷剧场|TONIGHT 19:00||masks,masks|crimson|song
pop|扭蛋宇宙|1000 CAPSULE TOYS||balloon,rocket|violet|hu
neon|夜光酒廊|COCKTAILS & JAZZ||wine|night|xing|k
chips|桌游部落|BOARD GAME CAFE||dice|teal|hu
equal|音浪歌房|ONNAMI KARAOKE BOX||note|plum|hu
burst|保龄大联盟|全道八折|24 LANES|star|cobalt|hei
neon|黑猫唱片|VINYL & CASSETTE||record|wine|hei|k
pixel|弹珠王国|INSERT COIN||pad|night|black
bulbs|银河舞厅|DISCO EVERY FRIDAY||star,record|grape|hu
ticket|天文馆|PLANETARIUM|A列 12番|moon|navy|song
film|胶片摄影馆|PHOTO STUDIO & BOOTH||camera|teal|you
ribbon|占卜之馆|TAROT · STARS · PALMS||moon,eye|grape|song
wood|松风堂|松|御果子司|松|wood|xing|u
noren|千代庵|||leaf|indigo|xing
wood|古町茶铺|新茶 · 抹茶 · 焙茶||teapot|woodl|li
plaque|万寿阁|旧城老铺 · 百年传承||fan|lacquer|li
noren|汤之花|||onsen|teal|li
scroll|墨香斋|笔墨纸砚 · 装裱||brush|ivory|xing
wood|鹤龟酒造|酒|酿造元|酒|woodd|li|u
seal|花见团子|三色团子 · 樱饼||sakura|blush|kai
plaque|福来当铺|||coin|forest|li
noren|荞麦处|||rice|crimson|wei
scroll|和服京染|浅云仲见世 · 二丁目||kimono|blush|kai
wood|竹细工|篮 · 帘 · 茶道具||bamboo|wood|kai|k
plaque|仁心药堂|本草 · 丸散 · 膏丹||gourd|woodd|kai
lanterns|浅云煎饼|||fan|indigo|kai
seal|人形烧本舗|红豆馅 · 现烤||daruma|cream|li
noren|鳗鱼川添|||fish|choco|xing
haz|东浜物流|HIGASHIHAMA LOGISTICS|B-3|truck|yellow|hei
metal|三崎制铁|MISAKI STEEL WORKS|EST 1961|gear|fblue|hei|w
haz|港湾仓库|BONDED WAREHOUSE|No.7|box|white|hei
tank|田中汽修|CAR SERVICE & PAINT||wrench|fred|hei|w
metal|海鸥冷冻|COLD STORAGE|-25C|snow|teal|hei
tank|鹤崎造船所|TSURUSAKI SHIPYARD||anchor|cobalt|hei
metal|澄川木材|TIMBER · PLYWOOD|TEL 4417|house|fgreen|hei|w
haz|施工中注意|SAFETY FIRST|安全|helmet|mango|hei|w
metal|联合集装箱|UNION CONTAINER LINE|UNCU 40|gantry|rust|hei
tank|北港燃料|KITAMINATO FUEL||drop|fyel|hei|w
haz|叉车作业区|FORKLIFT AREA|A-12|forklift|orange|hei
metal|松原轮胎行|TIRES 24H|03-7781|car|fred|hei|w
tank|丰文印刷厂|HOBUN PRINTING||pencil|fgreen|hei
metal|渔协市场|FISHERY CO-OP|朝 4:00|fish|fblue|wei|w
tank|第二变电所|NO.2 SUBSTATION||bolt|steel|hei
haz|废铁回收|SCRAP & RECYCLE|买取|gear|fgreen|hei|w`),
  v: rows(`
top|小熊拉面|营业至深夜|AM 2:00|ramen|red|hei
tiles|歌厅星海|KARAOKE||mic|violet|hu
discs|章鱼烧|||octopus|tomato|hu
side|月光酒吧|MOONLIGHT BAR ·  OPEN 18:00||moon|navy|you
burst|炸鸡大王|啤酒半价||chicken|mango|hu
zig|游戏乐园|GAME PARK||pad|teal|hu
arch|樱之咖啡|SAKURA||cup|blush|song
wave|海鲜市场|FRESH FISH||crab|sky|wei
lantern|居酒屋|||beer|tomato|li
flag|冷面|始||ramen|sky|wei
check|美式餐厅|||cherry,icecream|whitered|hu
gradv|夕阳露台|||wine|grape|you
bars|保龄球馆|BOWLING||star|cobalt|hei
bulbs|星渡影城|||film|crimson|hei
top|烤肉横纲|炭火烧肉|3F|cow|choco|wei
tiles|扭蛋王国|CAPSULE TOY||balloon|pink|hu
lantern|烧鸟|炭火||skewer|crimson|xing
side|天天火锅|HOT POT  ·  ALL YOU CAN EAT||pot|crimson|hei
burst|弹珠新世界|新台入荷||bolt|violet|hei
discs|冰淇淋|||icecream|pink|hu
flag|鲷鱼烧|热||fish|orange|hu
zig|漫画咖啡|MANGA 24H||book|yellow|hu
wave|夏日果汁|JUICE BAR||orange|mint|you
arch|塔罗小屋|TAROT||eye|lilac|song
bars|电玩俱乐部|ARCADE||invader|tomato|hei
gradv|屋顶花园|||sakura|teal|you
top|回转寿司|一皿一百|2F|sushi|cobalt|wei
check|热狗小站|||dog,milk|yellow|hu
bulbs|歌舞坂小剧场|||masks|green|song
tiles|炒面大厨|YAKISOBA||pepper|mango|hei
side|百灵歌房|HIBARI SING  ·  2F 3F 4F||bird|pink|hu
lantern|关东煮|||fish|mango|li
neon|海龙酒家|大酒楼||fish|ink|wei
neon2|金鱼茶餐厅|||teacup|pine|hei
neonarrow|荣记押店|||coin|night|li
neonround|四方麻雀|||dice|plum|hei
neonfill|灯火夜市|24H||star|wine|hu
neonsteps|鸿运海鲜|酒家||crab|ink|li
neon|明月冰室|冰室||icecream|night|kai
neon2|银汐舞厅|||record|plum|song
neonarrow|湾仔烧腊|||chicken|wine|hei
neonround|周公粥面|||steamer|pine|kai
neonsteps|大富贵|金行||gem|plum|wei
neonfill|鹭湾宾馆|HOTEL||bed|night|hei
neon|仙乐唱片|唱片||record|pine|xing
neon2|丽影照相馆|||camera|ink|song
neonarrow|地库酒吧|||wine|ink|hu
neonfill|龙凤礼饼|1968||cake|ink|li
neonsteps|兴隆药行|参茸||gourd|pine|kai
neonround|夜来香|||flower|ink|xing
neon|金孔雀|歌厅||mic|plum|li
neon2|潮州打冷|||fish|wine|wei
neonsteps|和安茶庄|名茶||teapot|night|xing
neonfill|好味大排档|OPEN||pot|pine|hei
neonarrow|桑拿浴室|||onsen|plum|hei
neon|飞鸿理发|发廊||scissors|wine|kai
floors|霁海大厦||7=诊所,6=法律,5=会计,4=设计,3=牙科,2=咖啡|tower|white|hei
clinic|青叶内科|内科 · 儿科|9:00-18:30|cross|whitegreen|hei
corp|辰星科技|TATSUBOSHI||chip|white|hei
half|微笑牙科|SMILE DENTAL||tooth|sky|you
vert|北极星设计事务所|KITABOSHI||star|ivory|hei
clinic|明眸眼科|隐形眼镜|10:00-19:00|eye|white|hei
floors|银杏会馆||8=花艺,7=瑜伽,6=书法,5=舞蹈,4=茶道,3=棋院,2=受付|leaf|whitegreen|song
corp|东都证券|TOTO SECURITIES||chart|ivory|song
top|向日葵塾|初中 · 高中|4F|cap|mango|hei
half|安居不动产|HOME & LAND||house|orange|hei
clinic|动物病院|猫 · 狗 · 鸟|急诊 24H|paw|teal|hei
vert|海岸建筑设计|COASTAL||house|navy|hei
corp|潮银行|USHIO BANK||wave|white|song
floors|星港广场||5=影院,4=书店,3=服饰,2=食堂,1=花店|star|cream|hei
clinic|整骨院|推拿 · 针灸|予约优先|heart|whitered|hei
side|霁海外语|SEIKAI LANGUAGE SCHOOL||globe|blue|hei
half|共享办公|CO-WORK 24H||cloud|mint|hei
vert|云端数据服务|NIMBUS||cloud|blue|hei
top|商务旅馆|空室有|HOTEL|bed|steel|hei
corp|海运会馆|MARINE HALL||anchor|grey|song
plank|鹤屋旅馆|宿||bird|wood|xing
gilt|万寿茶楼|||teapot|lacquer|li
ofuda|浅云寺|浅云||lotus|cream|li
couplet|福寿绵长|||bow|crimson|kai
curtain|澡堂汤屋|||onsen|indigo|li
stone|澄川神社|||torii|stone|li
plank|手打荞麦|麦||rice|woodl|wei
flag|花祭|春||sakura|pink|xing
gilt|御果子司|老铺||sakura|forest|kai
lantern|御神灯|||lantern|cream|li
ofuda|家内安全|守护||bell|ivory|kai
couplet|万事如意|||knot|red|li
plank|竹细工店|竹||bamboo|woodd|kai
curtain|古着和裁|||kimono|grape|kai
stone|鹿野山参道|||pagoda|stone|wei
flag|新酒|酿||sake|green|xing
gilt|百草堂药铺|||gourd|woodd|li
plank|笔墨纸砚|墨||brush|wood|xing
curtain|抹茶甘味处|||teacup|forest|li
lantern|夏祭|金鱼||fan|red|xing`),
  s: rows(`
letter|P|停车场||car|blue|lat
parking|P|空|24h ¥300|arrow|green|lat
cross|药||||whitegreen|hei
round|青空药局|AOZORA PHARMACY||pill|green|hei
bands|海鸥便利|24||gull|blue|hei
slash|星星便利|STAR||star|green|hei
tile|日日便利|DAY & DAY|7-23|sun|orange|hu
ring|月光咖啡|MOONLIGHT  COFFEE  ROASTERS||cup|navy|you
badge|海边咖啡|CAFE UMI||cup|sky|hu
badge|麦田面包|FRESH BREAD||bread|mango|hu
stamp|拉面||ramen|ramen|red|li
big|酒|SAKE & BEER||sake|crimson|li
ring|猫咖啡|MEOW  MEOW  MEOW  MEOW||cat|pink|hu
quad|书|||book,pencil|teal|song
badge|微笑牙科|DENTAL||tooth|sky|you
ring|动物病院|PET  CLINIC  24  HOURS||paw|mint|hu
letter|自行车|停放处||bike|blue|hei
hex|照相馆|PHOTO||camera|violet|hei
barber|理发|CUT 1200||scissors|whitered|hei
stamp|花|||flower|rose|xing
curtain|汤|||onsen|indigo|li
shield|港湾旅馆|HOTEL||bed|navy|song
hex|乐器行|MUSIC||note|tomato|hu
quad|玩|||dice,pad|violet|hu
round|无线计程车|TAXI 5520||car|yellow|hei
stamp|质|||coin|forest|li
tile|洗衣|COIN LAUNDRY|24H|washer|teal|hu
shield|宅配中心|PARCEL||box|green|hei
letter|充电|EV CHARGE||bolt|grass|hei
big|茶|SUMIKAWA TEA||teapot|forest|xing
hex|珠宝|JEWELRY||gem|lilac|song
crest|霁|SEIKAI CITY||wave|cobalt|wei`),
};
