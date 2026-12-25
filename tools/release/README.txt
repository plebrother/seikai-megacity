霁海都 SEIKAI  1.0 版（2026 年 12 月）
https://github.com/plebrother/seikai-megacity
(English below)

一座 48 × 48 公里的二次元画风城市，在浏览器里实时飞行、步行、坐车游览。
约 273 万栋建筑、2.9 万公里道路、30 条轨道线路，全部由代码生成。
由 Claude Opus 5.6 在 Claude Code 里完成。


怎么打开（Windows）

  1. 把压缩包完整解压到硬盘上（约 1.2 GB）。不要在压缩包里直接双击。
  2. 双击文件夹里的 start.cmd，浏览器会自动打开城市。
     黑色窗口不要关，关掉它城市就停止。
     如果 Windows 提示“已保护你的电脑”，点“更多信息”，再点“仍要运行”。

  不需要安装任何东西，也不需要联网。第一次打开要准备画面，会多等几十秒。


怎么打开（Mac，这种方式还没有在真机上试过）

  打开“终端”，输入 sh 再加一个空格，把 start-mac.sh 拖进窗口，按回车。


电脑要求

  带独立显卡的电脑，建议 16 GB 以上内存，用 Chrome 或 Edge 打开。
  觉得卡：右上角把“画质”改成“中”或“低”。
  笔记本有两块显卡时：Windows 设置 → 系统 → 屏幕 → 显示卡，把浏览器设为“高性能”。


操作

  拖动 = 转动视角      右键拖动 = 平移      滚轮 = 缩放      双击 = 飞到那里
  W A S D = 飞行（按住 Shift 加速）      Q / E = 下降 / 上升
  T = 自动巡游      G = 街头漫步      M = 大地图，点哪里就飞到哪里
  1 2 3 = 昼 / 夕 / 夜      B = 天气      C = 跟车兜风      X = 地铁透视
  / = 搜索地点      H = 隐藏界面（截图用）      ? = 完整说明


pictures 文件夹里有四张全城规划图和各个区的截图，电脑带不动时可以先看图。

已知问题：少数建筑会互相重叠，有些房子的出入口被挡住，海边步道有的地方走不过去。
完整清单、源代码和新版本都在上面的网址。

许可证：MIT，见 LICENSE.txt。附带的 three.js 和 Node.js 各有自己的许可证，
在 app/node_modules/three/LICENSE 和 runtime/LICENSE.txt。


----------------------------------------------------------------------


SEIKAI 1.0 (December 2026)

An anime-style city of 48 x 48 km that runs in the browser: fly, walk or ride through it.
About 2.73 million buildings, 29,000 km of roads and 30 railway lines, all made by code.
Made by Claude Opus 5.6 in Claude Code.


Start (Windows)

  1. Unpack the whole zip file to your disk (about 1.2 GB). Do not start it from inside the zip file.
  2. Double-click start.cmd. Your browser opens the city.
     Keep the black window open: closing it stops the city.
     If Windows says "Windows protected your PC", choose "More info", then "Run anyway".

  Nothing to install, no internet connection needed. The first start takes up to a minute longer.


Start (Mac, not tried on a real one yet)

  Open Terminal, type sh and a space, drag start-mac.sh into the window, press Enter.


Computer

  A dedicated graphics card, 16 GB of memory or more recommended, Chrome or Edge.
  If it is slow, set the quality at the top right to 中 (medium) or 低 (low).
  Laptops with two graphics cards: Windows Settings > System > Display > Graphics,
  set the browser to "High performance".


Controls

  Drag = turn      Right drag = pan      Wheel = zoom      Double click = fly there
  W A S D = fly (Shift = faster)      Q / E = down / up
  T = automatic tour      G = walk      M = big map, click to fly there
  1 2 3 = day / evening / night      B = weather      C = ride along      X = metro view
  / = search      H = hide the interface      ? = complete help (in Chinese)


Known issues: a few buildings stand in one another, the ways into some houses are blocked,
and some promenades cannot be walked through. The full list, the source code and new versions
are at the address above.

Licence: MIT, see LICENSE.txt. three.js and Node.js come with licences of their own, see
app/node_modules/three/LICENSE and runtime/LICENSE.txt.
