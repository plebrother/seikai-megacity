# 开发指南

[English](GUIDE.en.md)

这份指南说明项目怎么运转、怎么重新生成、改东西从哪里下手、怎么检查和打包。数据格式和各部分之间的约定写在[架构说明](ARCHITECTURE.md)里（英文），画风规则在 [STYLE.md](STYLE.md)（英文）。

## 整体结构

项目分成两半。生成器在电脑上离线运行，把整座城市算出来，存成约 1 GB 的数据。浏览器端读取这些数据，边走边加载，实时画出来。

```mermaid
flowchart LR
  plan["plan/<br>总体规划"] --> gen["gen/<br>生成器"]
  core["core/<br>共用代码"] --> gen
  gen --> build["build/<br>中间结果"]
  build --> data["public/data/<br>城市数据"]
  data --> src["src/<br>浏览器端"]
  core --> src
  build --> verify["verify/<br>检验"]
  data --> verify
```

**生成器**分 24 个阶段，每个阶段读取前面的结果。顺序和现实里城市的形成差不多：

1. 地形，河流、湖泊和海岸
2. 分区，干道，铁路，高速公路
3. 每个区自己的街道网，路口、坡度、信号灯
4. 街区划成地块，给每块地选一栋建筑
5. 附加内容：空中步道、过街天桥、滨水步道、公园、乡村、街头摆设、道路施工、收费站
6. 打包成区块

**浏览器端**按 500 米的区块加载，每个区块有三个细节层次，更远的地方用简化的远景。数据里不存建筑模型，只存每块地的大小、层数、类型和随机种子。模型由 `src/buildings/` 里的代码在浏览器的后台线程里现场搭出来，所以 273 万栋建筑只占 1 GB。

## 运行源码

需要 Node.js 22 以上，Chrome 或 Edge，以及带独立显卡的电脑。

```
npm ci
npm start
```

启动前要先有城市数据，见 README 的“从源码运行”。常用的网址参数：

| 参数 | 作用 |
|---|---|
| `?view=x,y,z,yaw,pitch,fov` | 从指定位置开始看。单位是米，x 向东，z 向南，y 向上；yaw 0 朝北、90 朝东，pitch 为负是往下看 |
| `?data=dev/<名称>` | 改用 `public/dev/<名称>` 里的数据，例如只生成的一个区 |
| `?layers=roads,terrain` | 只画指定的图层 |

`lab.html` 是样品间，用来单独看一类建筑、一件街头设施或一处地标，不需要城市数据：

```
http://127.0.0.1:8660/lab.html?family=houses
http://127.0.0.1:8660/lab.html?props=trees
http://127.0.0.1:8660/lab.html?landmark=castle
```

## 重新生成城市

```
npm run rebuild
```

- 从头生成约 20 分钟，需要 32 GB 以上内存。
- 之后会逐块检查全城有没有贴面闪烁，给有问题的房子换变体，把重叠的构筑物错开几厘米，压低盖住路面的土坡，再复查，约 40 分钟。只想快点看结果时，用 `node tools/rebuild.mjs --clean 0` 跳过这一步。
- 新城市先生成在单独的文件夹里，全部成功后才替换现在这座。想换回上一座：`node tools/rebuild.mjs --undo 1`。

只生成一个区约 20 秒，适合边改边看。它以已有的整座城市为底，所以 `build/` 里要先有一次完整的生成结果：

```
node tools/district.mjs
node tools/district.mjs test --d 15
```

不带参数会列出所有区的编号。生成后打开 `http://127.0.0.1:8660/?data=dev/test`。

## 改东西从哪里下手

| 想改什么 | 去哪里 |
|---|---|
| 区的位置和性质、地标位置、铁路、高速、河流 | `plan/` |
| 某种街道格局 | `gen/streets/<格局>.mjs` |
| 地块大小、建筑和地块怎么搭配 | `gen/lib/lot-table.mjs`、`gen/lib/parcel-kernel.mjs`、`src/buildings/select.js` |
| 建筑样式 | `src/buildings/<类别>.js`，写法见架构说明第 5 节 |
| 地标 | `src/landmarks/<名称>.js` |
| 路灯、树、车辆等小物件 | `src/props/` |
| 道路、铁路、公园等静态内容的画法 | `src/layers/` |
| 车流、列车、行人、船、飞机、天气、声音 | `src/systems/` |
| 光照、描边、材质 | `src/materials/` |
| 界面 | `src/ui/` |

只改 `src/` 里的样子，刷新网页就能看到，不用重新生成。改了 `plan/` 或 `gen/` 才需要。

有一条规则最重要：同一平面上不能有两个重叠的面，否则画面会闪烁。具体做法见架构说明第 2 节。

## 检查

| 命令 | 检查什么 |
|---|---|
| `node verify/module.mjs --family houses` | 单独一类建筑：贴面闪烁、面数、是否超出地块 |
| `node verify/tiles.mjs --data public/data --n 20` | 抽查 20 个区块：不同图层之间的闪烁、地面盖住道路 |
| `node verify/tiles-all.mjs --data public/data --out build/lint --lods 0,1,2 --threads 24` | 全部区块，约 25 分钟 |
| `node tools/zfight.mjs --views all` | 在真实画面里找闪烁 |
| `node tools/accept.mjs --build build --data public/data` | 全部验收（64 项），加 `--list 1` 只列清单 |
| `node tools/perf.mjs` | 沿固定路线飞一圈，测帧率 |
| `node tools/shot.mjs index.html shots/a.png --cam "x,y,z,yaw,pitch"` | 截图 |

读取 `build/` 的检查要先自己生成过城市，发布包里没有中间结果。要打开网页的工具使用电脑上装好的 Chrome 或 Edge，目前只在 Windows 上用过。

代码用 Prettier 排版，设置在 `.prettierrc.json`。

## 打包

```
node tools/release.mjs --name SEIKAI-1.0-windows
```

在 `release/` 里生成一个文件夹和一个压缩包，里面有城市数据、浏览器端代码和 Node.js 程序，别人解压后双击就能打开。

## 宣传片

宣传片的镜头、录制、配乐和环境音也是代码，见 [promo/README.md](../promo/README.md)。
