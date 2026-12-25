# 已知问题 / Known issues

[English below](#known-issues-of-version-10)

## 1.0 版的已知问题

下面 26 条都还没修。“规模”一栏没有注明的数字查过全城，写“约”的来自抽样，有几个百分点的误差。

| 编号 | 问题 | 规模 | 主要原因 |
|---|---|---|---|
| 1 | 坂谷十字路口的地标和周围楼房互相穿插，广场压在车道上 | 15 栋楼 | 这个地标没有预留地块 |
| 2 | 海虹大桥的引桥下有房屋穿进桥体 | 2 栋 | 同上 |
| 3 | 房屋四面被围，没有任何出入口 | 128,830 块地，占 4.7% | 街区中间的空地直接填房，没有配路 |
| 4 | 正门前被堵，只能走到侧面或背面 | 79,838 块地，占 2.9% | 同上 |
| 5 | 只有人能走到，车开不到 | 240,348 块地，占 8.8% | 同上 |
| 6 | 有车库或停着车，车却开不进来 | 车库约 3.3 万处，停车约 15.8 万处 | 选房型时不看门前有没有路 |
| 7 | 商铺的店面不临街 | 约 9.4 万处 | 同上 |
| 8 | 门外不到 1.3 米就是邻居的地 | 约 20 万处 | 摆房子时不看门的位置 |
| 9 | 断头路 | 44,957 处路端，其中多少不合理还没分类 | 街道遇到陡坡、水面或地块就截断，末端没有处理 |
| 10 | 画着车道线的街道直接撞上台阶 | 包含在第 9 条里 | 太陡的路段自动变成台阶，前一段路没有跟着变化 |
| 11 | 房屋之间留下没有用途的灰白空地 | 还没统计 | 划地后的边角料没有归属 |
| 12 | 海边和河边的步道走着走着被卡住 | 抽样 12% 的区块，走 146.5 公里有 95 处 | 步道上的设施和接缝没有按能不能走通检查 |
| 13 | 人行道上被障碍物卡住 | 抽样 1.2% 的区块，走 299 公里有 86 处 | 约七成是自动贩卖机 |
| 14 | 地标、车站等大型建筑与地形或周边设施互相挤压 | 还没查 | 各部分分别生成，没有统一的占地登记 |
| 15 | 相邻橱窗里的室内接不起来，像是每扇窗后各有一间房 | 约 58 万栋房子有两块以上的店面玻璃 | 每扇窗的室内都从自己的左边缘单独算起 |
| 16 | 滨水步道在桥头抬高后断开，没有台阶也没有坡道 | 1,007 处，在约 350 座桥旁 | 步道高度跟着背后的引桥升高，到桥下又压低 |
| 17 | 街道和步道之间隔着一条下沉的沟，走不过去 | 815 处，共 7.0 公里 | 步道最多做 6 米宽，剩下的窄条没有填平 |
| 18 | 人能穿过步道的背墙，走到步道板下面 | 363 公里步道里有 31.7 公里 | 背墙只有画面，没有登记成障碍 |
| 19 | 车站出口外没有路，平井田站整座建在河滩中间 | 13 座站的 18 个出口 | 站点位置是手工写定的，没有核对地形 |
| 20 | 堤顶小路被铁路截断 | 12 处 | 头顶净空不足的地方直接断开，不会绕行 |
| 21 | 下雪时，桥边和陡坡上的积雪是锯齿状的方块 | 只在雪天出现 | 遮挡判断只有五档，有些陡坡被当成平地 |
| 22 | 夜景里偶尔闪出一团小黑斑，只持续一帧 | 164 秒画面里至少 3 次 | 有个像素的颜色算成了负数，夜间的辉光把它放大 |
| 23 | 从高空快速落到街面时，路口没有人等灯，也没有车排队 | 每次快速降落后的头几十秒 | 车辆和行人到降落时才生成，过一阵才会聚到路口 |
| 24 | 屏幕分辨率越高，高空看到的夜景越暗 | 4K 下灯光只剩 900 行窗口里的 43% | 灯点和光晕的大小按像素数算，没有按画面大小算 |
| 25 | 从高空快速落到街面时，招牌、行道树、栏杆晚半秒左右才出现 | 每次快速降落 | 镜头快的时候不加载最精细的模型 |
| 26 | 夜里从高处俯看，湾仔町外的海面上有一条淡淡的笔直分界线 | 高度约 1,800 米时能看到 | 市中心上空的天光是一块竖着的发光片，会插进海面 |

第 3、4、5 条合计 449,016 块地，占 16.4%。

## Known issues of version 1.0

None of these 26 faults has been repaired yet. Numbers without a remark were counted over the whole city, numbers with "about" come from samples and may be off by a few percent.

| No. | Fault | How often | Main cause |
|---|---|---|---|
| 1 | The landmark at the Sakaya crossing and the houses around it stand in one another, its square lies on the carriageway | 15 buildings | no ground was reserved for this landmark |
| 2 | Houses reach into the approach viaduct of the big suspension bridge | 2 buildings | the same |
| 3 | Houses shut in on all sides, without any way out | 128,830 lots, 4.7 % | the middle of a block is filled with houses, but gets no paths |
| 4 | The front door is blocked, only the side or the back can be reached | 79,838 lots, 2.9 % | the same |
| 5 | People can get there, cars cannot | 240,348 lots, 8.8 % | the same |
| 6 | A garage or a parked car, but no way for a car | about 33,000 garages, about 158,000 parked cars | the choice of a building does not look at the road in front |
| 7 | Shop fronts that do not face a street | about 94,000 | the same |
| 8 | Less than 1.3 m between a door and the lot of the neighbour | about 200,000 | houses are placed without looking at their doors |
| 9 | Dead ends | 44,957 ends of streets, not yet sorted into sensible and senseless ones | a street that meets a steep slope, water or a lot is simply cut |
| 10 | Streets with lane markings run straight into stairs | part of no. 9 | stretches that are too steep turn into stairs, the street before them does not change |
| 11 | Pale empty ground without a use between houses | not counted | left-over pieces of the division into lots belong to nobody |
| 12 | Promenades along the sea and the rivers where you get stuck | 95 places on 146.5 km, 12 % of the tiles sampled | furniture and seams were not checked by walking there |
| 13 | Obstacles on sidewalks where you get stuck | 86 places on 299 km, 1.2 % of the tiles sampled | about 70 % are vending machines |
| 14 | Landmarks, stations and other large works squeeze into the terrain or things around them | not checked | the parts are generated separately, without a common register of occupied ground |
| 15 | The interiors behind neighbouring shop windows do not fit together, as if every window had a room of its own | about 580,000 houses have two or more shop windows | the interior of every window is counted from its own left edge |
| 16 | Promenades rise beside a bridge and break off, without stairs or a ramp | 1,007 places at about 350 bridges | the promenade follows the height of the approach behind it and is pressed down again under the bridge |
| 17 | A sunken strip between a street and a promenade cannot be crossed | 815 places, 7.0 km | promenades are at most 6 m wide, the rest is not filled |
| 18 | You can walk through the back wall of a promenade and get below its deck | 31.7 km of 363 km | the wall is drawn, but not known as an obstacle |
| 19 | No path outside a station exit, one station stands in the middle of a river bank | 18 exits of 13 stations | the places of the stations were written by hand and not compared with the terrain |
| 20 | Paths on dikes are cut by a railway | 12 places | where the headroom is too low the path stops instead of going around |
| 21 | Snow at bridges and on steep slopes ends in jagged squares | in snow only | the shelter test knows five steps only, some steep slopes count as level |
| 22 | A small black spot flashes up at night for a single frame | at least 3 times in 164 s of film | one pixel gets a negative colour and the glow spreads it |
| 23 | After a fast descent nobody waits at the lights and no cars queue | the first half minute after landing | cars and people are created at landing and need a while to gather at the junctions |
| 24 | The higher the screen resolution, the darker the city by night from the air | at 4K 43 % of the light of a window 900 lines high | lights and halos are measured in pixels instead of shares of the picture |
| 25 | After a fast descent signs, street trees and railings appear half a second late | every fast descent | the finest models are held back while the camera is fast |
| 26 | From high above at night a faint straight line crosses the sea | at a height of about 1,800 m | the glow above a centre is an upright sheet that cuts the water |

Numbers 3, 4 and 5 together: 449,016 lots, 16.4 %.
