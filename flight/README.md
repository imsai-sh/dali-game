# 云上大理

在浏览器里探索苍山洱海的 3D 游戏。航点地图有 11 个目的地，10 个有地面街区或步道，洱海可以贴水滑翔。玩家默认进入同一个世界，也可以独自探索。基于 Three.js、TypeScript、WebGL 2。地表、卫星影像、着色器与模型数据随静态站点分发，运行时无需访问外部地图服务。

原创程序代码及配套技术文档使用 [MIT 许可证](../LICENSE)。独立素材和地图数据的使用范围见[第三方素材与许可](THIRD_PARTY.md)。

## 特别感谢

感谢 **w1379 和 [Edinburgh Through the Lens《爱丁堡之花》](https://github.com/w1379/Edinburgh-Through-the-Lens) 的贡献者**。他们公开了如何从真实路网搭起一条街，如何用雨后路面的反光、街边的车流和长焦镜头表现城市的日常。这些细节给了我们制作大理街景的灵感。

街上的三款汽车和自行车改编自该项目的[原创模型](https://github.com/w1379/Edinburgh-Through-the-Lens/blob/71a5a3d8fbad95aceff3ff4936ea2b9edc72057f/THIRD_PARTY.md)，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用。我们为浏览器重新打包了网格，调整了材质、配色和动画。详见[模型署名](public/world/promenade/credits.txt)和[第三方素材与许可](THIRD_PARTY.md)。

## 运行和预览

在 flight 目录用 Node.js 22.12+ 运行。

```sh
npm ci
npm test
npm run build
npm run cf:dev
```

在浏览器打开 [本地游戏](http://localhost:4190/)。联机测试使用 Wrangler 的本地 Worker 和 Durable Object，修改网页后重新执行 `npm run build` 并刷新。单人界面开发可用 `npm run dev`。在 URL 末尾加 `?stats` 查看帧率和画布分辨率。单独托管 `dist/` 可以玩单人模式，联机需要同时运行 `worker/index.ts`。发布时请保留 `credits.txt`、`licenses/`、`world/promenade/credits.txt` 和[区域数据库下载入口](THIRD_PARTY.md)。

手机测试时保持上述本地服务运行，再在另一个终端执行 `npm run lan`。在同一 Wi-Fi 下打开终端打印的地址。此命令取 macOS 的 en0 地址，使用 8080 端口，只转发游戏的 WebSocket 请求。手机与电脑共用本地世界。

### 在 iPhone 上隐藏 Safari 顶栏

在 Safari 中打开游戏，点「共享」→「添加到主屏幕」。若出现「作为网页 App 打开」，请保持开启。点「添加」后从主屏幕的「云上大理」图标启动，横过手机即可游玩。该入口仍从当前站点加载游戏，局域网测试时请保持服务运行，手机和电脑连接同一 Wi-Fi。主屏幕图标指向游戏首页，电脑的局域网地址变动后需要重新添加。

临时体验可点地址栏左端的页面菜单，再选「更多」→「隐藏工具栏」。在不支持网页全屏的 iPhone 上，游戏右上角「更多设置」里的全屏按钮会显示这两种方法。从主屏幕启动后无需显示此按钮。

## 操作

玩家是「小洱 · 苍山云团」。默认从龙龛湖畔贴地出发。W / S 前进后退，A / D 横移，拖动转身，左右方向键也能转向。按住空格或 E 上升，Q 下降，松开会减速悬停，贴地后跟随地面和台阶。Shift 加速，F 自动漫游。手机横屏下左摇杆移动，拖动背景环视，右侧箭头升降。竖屏暂时停止，旋转回来继续。

在街区可以离开主路、进入部分店铺或民居。在龙龛还可以穿过后院、贴水滑翔。按 5 / 6 / 7 升至 50 / 100 / 300 米，在龙龛按 B 从湖面回望，0 在脚下的可用表面降落。有遮挡时请移到露天再使用定高飞行。在精细街区外，按 0 或点「降落」会沿当前位置降到地形或水面。跨越街区边界时会自动抬升一段，避免地面高度衔接时穿模。

在设有住宅的街区，走到室外点「访民居」或按 N，会飞到附近民居门前。按 W 进门，直走上楼，在门厅和过厅按 A / D 横移进两侧房间。拖动画面或按左右方向键转身。三层住宅要从二楼侧廊绕回临街一端，才能继续上楼。在门边点击门扇、点开关门按钮或按 X 开关门。可从 [民居门前](http://localhost:4190/?view=home)、[会客厅](http://localhost:4190/?view=lounge)、[卧房](http://localhost:4190/?view=upstairs)、[三层民居](http://localhost:4190/?view=loft) 或 [宽门住宅](http://localhost:4190/?view=garage) 开始。房屋名称和室内布局为游戏虚构。门状态在当前页面内保留，离开再回来仍有效，未跨端同步。

可直接打开 [龙龛路口](http://localhost:4190/?view=courts)、[湖边树下](http://localhost:4190/?view=grove)、[花房后院](http://localhost:4190/?view=yard)、[宽门旅店](http://localhost:4190/?view=inn)、[窄门山居](http://localhost:4190/?view=narrow)、[咖啡店到背街](http://localhost:4190/?view=cafe) 或 [村巷漫游](http://localhost:4190/?view=lane)。车辆、店招、室内和人物均为游戏内容，不能用来判断实际可通行路段或店铺营业情况。

[小洱正面](http://localhost:4190/?view=cloud) · [湖面回望](http://localhost:4190/?view=bay) · [百米上空](http://localhost:4190/?alt=100) · [古城飞行](http://localhost:4190/?flight)。滚轮调整街区镜头视野。

- M 打开航点地图。点航点后沿弧线飞往目的地，抵达后可按 0 或点「降落」。点空中的地标或区域地图圆点会飞到地标前悬停。可按 Esc、拖动或用方向键中断。
- F 在手动和沿当前航向巡航间切换，R 返回洱海环线起点。
- V 依次切换跟随、精灵正面和第一视角。狭窄室内会自动缩短镜头距离，必要时临时隐藏小洱。P 暂停，暂停时可以拖动取景。
- H 隐藏或恢复界面。右上角可查看玩家、设置声音、拍照或打开 GitHub 仓库。点「更多」可调节光照、打开操作手册或切换全屏。手机可长按飞行照片保存。
- G 打开地点探索，标题旁可切换区域。点列表项可看介绍、收藏或选择飞到这里。按 W 或推摇杆继续飞行。初来路线标示大致走向，所有距离按地图平面直线计算。
- 点右上角声音图标开启播放，分开调节音乐和环境音。浏览器本地保存收藏、音量、曲目选择和独自飞行偏好，按需加载 MP3。
- 默认关闭声音。普通巡航有地形保护和边界回转，地形外圈只用于远景。

## 古城地面探索

- 从[南门](http://localhost:4190/?view=south-gate)按 F 沿复兴路往北走，经过[五华楼](http://localhost:4190/?view=old-town)、人民路、洋人街、玉洱路，走到[北门](http://localhost:4190/?view=north-gate)。也可直接看[五华楼低空](http://localhost:4190/?view=wuhua)或[古城屋顶](http://localhost:4190/?view=roofs)。
- 从[人民路口](http://localhost:4190/?view=renmin)朝东按 F，沿人民路向[洱海门](http://localhost:4190/?view=erhai-gate)走。手动转向或移动可以随时接管。街名来自地图，牌子造型与位置为游戏布置。
- 按 M 飞往龙龛码头，抵达后按 0 可降到湖面。飞回大理古城后同样可以降落。也可用[龙龛入口](http://localhost:4190/?view=longkan)。指定区域和室内机位可用[古城民居](http://localhost:4190/?region=old-town&view=home)。
- 地面范围约 1.57 × 1.59 公里，地面按统一高度平整。含渲染缓冲区共用到 992 个地图轮廓，其中北门轮廓参与城门建模。复兴路主轴约 1,454 米。145 间沿街店与 8,202 栋补建民居为推算，符合室内规则的有 8,018 栋。地点探索面板独立使用地图及导览数据，虚构铺面不表示实际商户或营业状态。
- 街景参考[复兴路沿街建筑](https://dali.yunnan.cn/system/2021/01/21/031248395.shtml)和[五华楼形制](https://yn.yunnan.cn/system/2019/10/28/030505387.shtml)。楼高、开间、铺面、花木和室内均为程序建模。重点街道以外的细节密度较低。

### 街区数据与复用

`src/shore/index.ts` 根据已解锁的区域包选择街景。跨区时先取目的地的几何数据，飞离原街景、接近下一区域后再切换渲染和碰撞，同一时间只显示一个精细街区。保留当前精灵、联机身份和按区域记录的门状态。局部坐标在 `route.ts` 与公共投影之间转换。

- 区域包里的 `promenade` 指定原点、朝向、路段、局部高度、外观种子、店名和初始机位。湖岸用 `waterfront`，城镇用 `city`。通过 `npm run pack -- --check public/world/regions/old-town` 验证数据包。
- `city.links` 连接主路的其余地图线段，`through` 补充经过的门楼，`gatePlans` 合并同一门楼的轮廓和地点记录。主街沿局部纵轴单调。横街的 `crossings[].ways` 按局部横轴递增排列。`offsets` 每项依次为道路编号、路点序号、纵向偏移米数，只调整自动漫游，保留地图库原线。人民路其中一处道路中心线贴到房角，行走线在路内向南让出 1.32 米。
- `city.js` 按地图轮廓和街巷预留空间，再拟合铺面和植被。`gates.js` 生成门楼并在城墙和碰撞体上留出通道。新增同类街区可以复用这些模块，特殊地标或不符合主轴条件的路网需要补充模型或路线规则。
- `tools/city.test.mjs` 检查古城路网、铺面入口、七个门洞与实体墙、两条自动漫游路线、起降和场景重建。

## 喜洲地面探索

直接去[四方街](http://localhost:4190/?view=xizhou)、[市上街](http://localhost:4190/?view=shishang)、[东安门](http://localhost:4190/?view=dongan)或[广场上空](http://localhost:4190/?view=xizhou-air)。按 M 选择喜洲，抵达后按 0 降到广场。在市上街按 F 可沿主街漫游。点选配置了到达机位的导览地标，精灵会飞到地标前的上空，降落由玩家决定。

- 喜洲使用同一个城镇生成器。约 540 米的主街取自地图道路 `w424487421`，包含两侧步行空间的铺地宽度按 8 米处理。地面活动区约 970 × 1,192 米，地表做了平整。包含边缘缓冲区共使用 290 个地图建筑轮廓。87 间沿街铺面及 4,049 栋有室内的推断住宅由程序生成。
- 四方街的位置取自地图地点 `w56133250`。广场比例和牌坊位置参考[重庆晨报的四方街介绍](https://epaper.cqcb.com/html/202404/12/content_453404.html)，形制参考[古镇喜洲牌坊](https://gs.ctrip.com/html5/you/sight/dalicity1445616/5062422.html)。`arch.glb` 是原创近似模型，尺度、朝向、树木和摊位为美术布置。可在项目目录执行 `node tools/stone-arch.mjs` 重新生成这个示例资产。
- 主街和广场外，背街店面、室内和房高主要靠推算。招牌用于营造街市氛围，查找真实地点请使用地点探索面板。

## 环湖和山地

| 入口 | 体验 | 主线长度（约） |
| --- | --- | ---: |
| [才村](http://localhost:4190/?view=caicun) | 沿月华路走向洱海 | 838 米 |
| [双廊](http://localhost:4190/?view=shuanglang) | 民族文化街的白墙店铺和支巷 | 814 米 |
| [挖色](http://localhost:4190/?view=wase) | 镇中街巷、摊棚和小店 | 878 米 |
| [小普陀](http://localhost:4190/?view=putuo) | 从环海东路一侧看岛，飞向[岛边](http://localhost:4190/?view=putuo-w310515894) | 1,054 米 |
| [下关](http://localhost:4190/?view=xiaguan) | 从兴盛大桥看车流，接洱河南路 | 845 米 |
| [海舌](http://localhost:4190/?view=haishe) | 树荫、浅滩和湿地步道 | 1,321 米 |
| [苍山](http://localhost:4190/?view=cangshan) | 洗马潭、[木栈道](http://localhost:4190/?view=boardwalk)与山坡 | 317 米 |
| [洱海](http://localhost:4190/?view=erhai) | 湖面出发，向苍山方向低飞 | 开放水面 |

七条新主线按游戏内中心线合计约 6.07 公里，有 44 个预设地面机位。城区的局部地面做了平整处理，山地在洗马潭周围保留 384 米见方的平缓区，外围逐渐与高程网格衔接。精细区以外可以沿全局地形低飞，仅有基础高度保护。未覆盖整个大理州。店招、摊棚、行人、车辆和室内由程序生成，建筑轮廓和水体的地图覆盖随位置而异。

### 从地图生成水陆边界

先更新目标区域的道路、几何和地形，再从 `flight` 目录运行以下命令。使用已安装 NumPy 和 OpenCV 的 Python 环境。省略区域标识会处理目录里所有带 `city.setting` 的区域。

```sh
.venv/bin/python tools/landscape.py putuo xiaguan
npm run pack -- --check public/world/regions/putuo
npm test
```

- `city.setting` 有村镇 `village`、市集 `market`、河滨 `river`、湖岸 `coast`、湿地 `marsh`、山地 `summit` 六种。`city.sides` 指定铺面沿主路哪一侧排布，取局部横轴方向 −1 或 1，步道留空。
- `tools/landscape.py` 用已有的湖面掩膜、街道、水域、建筑轮廓和岛岸数据生成 `city.ground`。每块首环为陆地，其余环为水域孔洞，以局部 x、s 米数交替存储。河道宽度、岸边留白及栈桥尺寸经过估算。网格采样间距不代表原始影像精度。调整锚点、旋转、道路、岛岸或水域后需重新生成。
- `landscape.ts` 提供水陆判定、山坡高度插值和桥面坐标。绘制、碰撞和交通共用这些数据。`park.js` 生成岸边、栈道、桥栏和山脊。`region.json` 顶层的 `skim` 可单独指定水面起点，依次为投影 x、z 和航向弧度。
- `tools/landscape.test.mjs` 检查机位、导航、升降、桥面净空及水面落点，并每隔半米沿主路检查静态碰撞。降落时若有车辆或行人临时占位，精灵会尝试在相同高度附近找空位，找不到会悬停。

## 用区域包扩充地面街景

在 `flight` 目录操作。已有地图包可以从一条双侧街道生成草稿，沿湖单侧布局另需提供岸线和水域数据。

```sh
npm run detail -- caicun w817877090 --template xizhou
npm run pack -- --check public/world/regions/xizhou
npm run sync:packs
```

第一条命令根据才村邑福路生成 `.cache/details/caicun/region.json`，借用喜洲的风格和铺面词表。默认只生成草稿。可以在道路 ID 后指定从 0 开始的起止节点序号。工具从现有路网计算局部方向、原点、长度和起始机位，从高程数据取地面高度。它不会复制参考区的地标、逐栋覆盖、导览或道路。检查岸线、街宽、路口、店名和降落点后，可将审过的配置放入目标区域目录。要直接采用生成值，在第一条命令末尾加 `--apply`，仅可用于还没有街景的区域。新区域目录仍通过下文的 `npm run pack` 导入。

第二条命令校验指定区域。首次使用运行 `npm run build`，之后仅更新数据时运行第三条命令并刷新浏览器。它会先校验区域数据和地标，按区更新内容摘要。普通街区依赖 `region.json`、`streets.json`、`town.bin`、`lanes.jpg`。只有配置了特殊建筑的区域才需要额外的模型文件。

### 区域配置约定

`promenade` 的本地坐标为横向 x 与沿街 s，单位为米。与区域顶层 `view` 使用的角度制不同，这一层方向和机位角度都用弧度。保持 `id`、`seed`、建筑地图 ID 或投影坐标不变，重新载入时外观选择保持稳定。调整主街开间和退距会重新排布推断铺面。

| 配置 | 含义 |
| --- | --- |
| `scenes` 和 `arrivals` | 机位数组为 x、s、离地高度、朝向、俯仰。`arrivals` 把地点 ID 对应到附近地面机位，飞行时对准原始地点 |
| `detail.version` | 当前为 1，老包可以省略整个 `detail` |
| `detail.finishes` | `walls`、`frames`、`tiles` 分别为墙面、窗框、瓦片的十六进制色板。`windowScale` 控制窗宽，`veranda` 控制适合建廊的住宅生成阳台的概率 |
| `detail.overrides` | 以地图建筑 ID 为键，覆盖这栋楼的部分外观参数，不改变轮廓 |
| `detail.frontage` | `modern`、`flowers`、`awnings` 为选择概率。双侧街道另支持 `width` 和 `setback` 的最小、最大值，以及 `thirdFloor` 的概率 |
| `detail.paving`、`detail.soil`、`detail.planting` | 城镇主街铺装和地色，街树间距范围 `spacing` 与开花概率 `flowering` |
| `detail.models` | 可选的区域地标数组。以喜洲的 `arch.glb` 为范例，文件放在同一包中，文件名只用小写字母、数字和连字符。每个文件最大 24 MiB，使用内嵌资源的静态 GLB |

地标 `at` 可填地图地点 ID 或区域统一投影坐标。模型使用 +Y 朝上、−Z 朝前，`yaw` 相对街道局部轴，`scale` 为等比缩放。`reserve` 是预留地面的半宽与半深，`pavement` 可指定广场铺地色。预留范围会避开推断房屋。已有地图建筑只有显式指定 `replaces` 并通过位置检查才会被替换。模型加载失败时保留原建筑并跳过该模型的碰撞。

`boxes` 的每行依次为横向偏移、前向偏移、半宽、半深、底高、顶高，随模型一起缩放。用多块碰撞体为门洞留空。`props` 每行为类型、横向偏移、前向偏移和参数，位置为相对地标的实际米数。类型包括 `tree`（高度）、`visitor`（朝向）、`stand` 和 `parasol`（配色序号）、`flowers`（填 0）。更换 GLB 时同步核对尺寸和碰撞。范围、间距和字段限制见 `src/shore/detail.ts`。

## 苍山远景验图

[龙龛湖面回望苍山](http://localhost:4190/?view=snowline) 固定在湖面上约 131 米，朝向 234°，按 H 可隐藏界面。每轮地形、光照或雾效改动都打开以下实拍对照截图，在桌面和手机横屏分别检查。

- 用[云南网雪后实拍](https://m.yunnan.cn/system/2024/01/26/032924071.shtml)核对山脚、蓝灰色林带、山脊和云的层次。向西飞出街区再返回，检查山体是否被雾盖平，山脚有无裂缝，岸线有无被地形遮住。
- 用[新华社洗马潭雪景和航拍](https://imgs.xinhuanet.com/photo/20251125/1f8b3a346cc6401c8e8fe6cca8362969/c.html)核对[洗马潭](http://localhost:4190/?view=cangshan)附近的覆雪灌丛、石块和山坡。转向低山时检查雪线，晴天和日落各看一次。
- [秋季航拍](https://yn.yunnan.cn/system/2026/10/21/034178238.shtml)用于辨认岩壁和林地的形状。游戏选取雪后初晴的景色，积雪、云层和村落外观为模拟。照片只用于人工核对，客户端不加载参考图。

街区与全图共用现有高程和卫星纹理。街区使用 `src/shore/range.ts` 在地图坐标下采样，转到街道坐标后与近景衔接。`src/scenery.ts` 按高程、坡度、朝向、地形遮蔽和固定的空间纹理混合林地、岩面与雪。海拔零点换算与 `tools/world.py` 一致。`npm test` 检查街区变换、湖面净空、山顶栈道附近高程以及远处地形采样。

## 龙龛地面体验段

本次选用龙龛区域包中洱海生态廊道的连续中心线，平滑后约 1,324 米。公共坐标系沿用原来的 UTM 米制投影。地面街道以洱海水面为基准做平整处理。近景岸线取自湖水掩膜，在与路面相交处作避让。近处房屋为手绘风格，远山使用大地图地形。

- 区域包的 `region.json` 通过可选 `promenade` 字段指定道路编号、采样范围、锚点、旋转角、岸线、随机种子和招牌。更新湖面掩膜后用 `.venv/bin/python tools/shore.py longkan` 重采样。采样段须沿局部纵轴单调。飞往新航点会预取目的地，进入街区时更换当前的地面场景。
- `src/shore/route.ts` 负责坐标、沿线里程和弯道宽度。`lots.js` 从 `streets.json`、`town.bin` 分出 40 条带地图轮廓的建筑记录和 2,513 条周边推断民居。根据道路、现有轮廓和可用进深另排 42 个艺术化铺面，其中 19 个带后院。与主街平行的支巷优先保留，较浅的地块采用前后贯通的铺面。房高、材质、内院和外观按规则补齐。游戏的地点探索面板使用原有导览和地图索引，招牌不进入该索引。
- `style.ts` 用区域编号、区域种子、类别和建筑地图编号决定外观。没有编号时用厘米取整的投影坐标补位。六类外观分别组合墙色、窗格、木作、挑廊、百叶和花饰。修改区域种子会改变整片外观。导入数据时请保留原始编号和投影坐标。`npm test` 检查记录重排、树形重建及跨块、升空后重返的几何一致性。
- `quarter.js` 维护街区主体和近景分块。`facade.js` 依照外墙长度和朝向布置门窗、栏杆与墙脚。`grove.js` 绘制树根、枝干、叶簇。`paint.js` 按 64 米路段管理街景，保留《雨过天青》的车辆。去掉旧行人与骨骼数据后，原始素材包约 2.19 MB，包中旧的简化远山已停用。日常构建使用现成贴图，若备有原始素材，可用 `node tools/shore-materials.mjs` 重新压制。来源见 `public/world/promenade/credits.txt`。
- `residences.ts` 在推断地块里筛选不重叠、可留出入口的住宅。按附近道路、长宽与高度计算正面、楼层和楼梯。种子来自建筑坐标与记录，房名取自区域包的 `promenade.homeNames`。当前龙龛 2,478 栋能生成室内，其中 1,789 栋为多层，35 栋沿用封闭外壳。另有 40 栋按地图轮廓保留外形，未开放室内。
- `dwelling.js` 和物理系统使用同一份住宅平面图。23 米内实例化室内、门窗和家具，离开 30 米或升到 30 米后回收，保留屋顶并恢复远景立面。台阶用连续斜面支撑，装饰小件不单独做碰撞。输入 `?view=home&stats` 可看帧率及当前载入的住宅数。`npm test` 会逐栋检测门前净空、家具重叠、楼梯与回廊，另抽取不同户型验证开关门、走动、车辆和卸载。
- `rooms.ts` 生成店铺一层，绘制与碰撞共用门洞和家具尺寸。室内布局是示意设计，未测绘。用 `physics.ts` 在浏览器里通过 Rapier 3D 检测碰撞和落脚面，精灵在地面和空中始终使用同一个球形碰撞体。先查询近邻，再做相交检测。树木只计算树干。街边细节随街块回收。地面由岸线、栈桥和路面等分层采样，重力、速度和转向由本地运动控制器计算，碰撞以停下或沿墙移动为主，未模拟变形、破坏和翻滚。
- `src/motion.ts` 提供统一输入、速度曲线和镜头阻尼。`travel.ts` 处理街区地面采样、碰撞、进屋和降落，`pilot.ts` 处理地形避让、远途导航和跟随。网络消息的 `mode` 仅表示贴地或空中。居民与交通在客户端模拟，不单独联网。
- `src/actors/cloud.ts` 生成小洱的云卷、方巾、羽翼和铃铛，`resident.ts` 生成竹帽居民。玩家与同伴用同一套造型，独立更新动作并复用材质与几何体。新增玩家造型时，在 `shared/flight.ts` 的 `skinIds` 添加 ID，在 `src/actors/index.ts` 的 `skins` 注册返回 `Rig` 的工厂。朝向为局部 −Z，单位为米，模型中心距支撑面约 0.474 米。只发送受校验的 `skin` 标识，省略时使用默认云团。

### 龙龛码头与古渡

从[码头栈桥](http://localhost:4190/?view=pier)、[水杉观景台](http://localhost:4190/?view=dawn)、[水面](http://localhost:4190/?view=shallows)、[古渡广场](http://localhost:4190/?view=gate)或[码头上空](http://localhost:4190/?view=harbor)进入同一张地图。在[圆门前](http://localhost:4190/?view=passage)按住 W 可直接穿过左侧圆门。

- [临湖街口](http://localhost:4190/?view=inns)、[沿街店面](http://localhost:4190/?view=gallery)和[码头建筑](http://localhost:4190/?view=wharf)可查看临湖建筑。区域包设置 `promenade.architecture` 为 `lakeside` 时，沿街铺面和本段路向内约 85 米内的近岸住宅使用白墙、窄框窗和低坡灰瓦等设计。省略此项或指定 `courtyard` 可沿用原样式。
- 造型参考[龙龛航拍](https://upload.dlzrm.cn/1/2026/0709/1783583169927943.jpg)和[才村临街照片](https://guideme.city/dali/caicun_longkan_minsu/images/d5db2eb5-e3ad-4c06-b680-ff3f7f1764631709008411770.jpg)。有地图轮廓的建筑保留原顶点，其他铺面按道路和可用空间推算。招牌、开窗、阳台和屋面由地块种子生成，仅供游戏展示。渲染和碰撞共用 `inn.ts` 的屋顶、阳台参数以及 `rooms.ts` 的入口尺寸。
- 区域包里的可选 `promenade.waterfront.source` 记录 OSM 要素编号、Sentinel-2 影像编号和采样范围。`design` 控制照壁位置与字样、安静路段和码头建筑样式。`promenade.scenes` 只定义镜头起点。没有湖岸图层时沿用原来的湖水掩膜。
- 先按下节生成 OSM 缓存和岸线，再运行 `.venv/bin/python tools/waterfront.py longkan`。它从本地提取地图要素，首次运行按范围读取 B03 和 B08 波段，之后可用缓存重建。采样范围超出缓存时自动重新裁切。运行时无需访问影像服务。
- 沿局部纵轴 870 米取 175 个断面，原始分辨率 10 米，间距 5 米来自插值。用 NDWI 估算开阔水面，`survey.ts` 再结合铺装、湿地、码头建筑和道路约束可通行的岸边。16 个树木点位来自 OSM，树高、树种及季相均为美术推断。栈桥沿 3 条地图轴线铺设，观景台尺寸、照壁造型与朝向为示意。
- `water.js` 用同一条岸线绘制水深过渡、阴影和倒影。`landing.js`、`cypress.js` 和 `reeds.js` 分别绘制码头与照壁、水杉和岸边植被。几何体使用稳定种子。路面和水面共用一次反射渲染，高空逐步切换为天空近似。
- `npm test` 包含图层缺失回退、坐标往返、公园内推测铺面排除、建筑落岸、水杉几何重建、观景台落脚面和照壁通行测试。

## 数据与重建

运行、测试和网页打包只需要预生成的 public/world/。重新烘焙需要 Python 3.12、curl、网络和额外的工作空间。以下两个脚本均在本机处理数据，先执行 world，再执行 detail。下载文件和中间产物存放于 .cache/。

```sh
uv venv --python 3.12
uv pip install numpy scipy opencv-python-headless pillow rasterio
.venv/bin/python tools/world.py
.venv/bin/python tools/detail.py
```

地形用 Copernicus GLO-30 转 UTM 47N。原点为东 620000、北 2850000 米，水平坐标向东与向南，高度参考洱海水面。原始数据约 30 米，游戏使用 48 米格网和四级地形网格。场景深度按飞行观感处理。画面中心 40 × 48 公里使用 Sentinel-2 真彩色影像，远处由地形和程序着色延展。飞行边界为约 31 × 42 公里的椭圆。数据及署名详见 public/credits.txt。

地图与水面轮廓由地表影像、高程和连通水域推算。缺少测绘轮廓的房屋、树冠和船只按程序近似生成。视点按景观构图设定。云雾与明暗为艺术化处理，日期与天色无关。除大理古城、喜洲和龙龛精细区外，这一层主要服务空中观景。

## 古城样板与声音

在 2.56 × 2.56 公里的区域内，以 OpenStreetMap 的道路中心线、街名、城墙、部分建筑轮廓和地点位置为依据。云南快照由 Geofabrik 提供。将同一份路网用于游戏地面、雷达、导览与行人路径。古城内有 954 段道路及步道等要素、1,282 个测绘建筑底面和 7 处单独制作的城楼或城门。总共 14,213 个普通建筑体中大多数是根据道路、住宅用地和庭院布局推测。远景层主要适配空中视角，屋檐、立面、屋高、摊位与人车都不能代表当下实况。

地点目前由 23 条导览、79 条地图餐饮索引和 40 个额外的街巷观察点组成。搜索与飞行均使用离线快照。只有主动点击高德地图才会在新标签按城市和名称查询，不传游戏坐标和设备位置。商户数据可能过期，使用前请再次核对。数据文件、授权、曲目及导览来源见 public/credits.txt。

只需在想更新数据时重新运行以下步骤。首次构建请先创建上面的虚拟环境，另需 ffmpeg。更新快照后应复核导览中使用的 OSM 编号、区域边界和署名。

```sh
uv pip install osmium shapely pyproj soundfile
mkdir -p .cache/city
curl -fLsS --retry 2 https://download.geofabrik.de/asia/china/yunnan-latest.osm.pbf -o .cache/city/yunnan.pbf
.venv/bin/python tools/extract.py
.venv/bin/python tools/town.py old-town
.venv/bin/python tools/canopy.py
.venv/bin/python tools/score.py
```

tools/score.py 在本机构建两首原创器乐曲和两条合成环境音。钢琴音色来自 Alexander Holm 的 Salamander Grand Piano V2，按 CC BY 3.0 使用，缺失的音样会按需下载。环境声根据离地高度、速度和地表高度平滑混合。

## 区域包

每个含街区数据的 `region.json` 在顶层通过 `mapDatabase` 记录署名、来源和数据库许可。新增区域时请同步更新[站点署名](public/credits.txt)，运行 `npm run check:licenses` 检查。拆分数据包或设计解锁机制时，请保留[衍生数据库的下载方式](THIRD_PARTY.md#地图和高程)。

飞行、导览、联机和建筑绘制由程序提供。导览文字、街道、区域范围、巡航起点、航线、地标位置、地图标注和解锁标识由数据包提供。当前有 10 个细化区和一条独立的洱海环线。古城、下关和喜洲有较多测绘建筑，双廊、龙龛等地的房屋主要靠道路与用地推测。岛岸、桥梁、码头、楼阁、轨道和索道使用可复用的近似模型。

| 文件 | 内容 |
| --- | --- |
| `public/world/regions/index.json` | 坐标系、区域目录、起点和返航航线 |
| `public/world/regions/access.json` | 本地开放策略，键为每个包唯一的 `unlockId` |
| `<id>/region.json` | 第 1 版描述文件，参考 `old-town` 或 `shuanglang`。位置单位为米，角度为度。`area.center` 为正方形中心，`size` 为边长。`cruise.path` 首点应与 `view` 对齐。`guide` 的 ID 对应 `streets.json` 的 `places` |
| `<id>/streets.json` | 路网、水体、地点及餐饮索引，由雷达、搜索和街区共用 |
| `<id>/town.bin` | gzip JSON，建筑、植被及区域特征的布局 |
| `<id>/lanes.jpg` | 与区域方形边界对应的地表贴图，北朝上 |

运行时先读目录和已开放的导览索引。接近区域或选择目的地时才加载几何和地表，空中视图同时绘制至多两个区，保留至多三个已建场景。地面视图一次激活一个街区。重做一处细节时只需改对应 `region.json`，使用上面的云南快照运行 `.venv/bin/python tools/town.py shuanglang`。仅改文字和巡航参数无需重新烘焙。首次构建之后，运行 `npm run sync:packs` 可只更新本地预览目录中的区域文件。工具会按区计算内容摘要，将版本写入预览目录的清单，刷新网页即可获取更新。移除文件时应重新完整构建。区域仍共用当前大理地形和坐标系，新的特殊造型或换城市还要扩展模型生成器或全局地形。

将已制作的区域目录交给开发工具即可校验和登记。下例的目录名仅为示例，第二个命令会把新包设为待解锁，去掉 `--locked` 可按包内默认值导入。重复的目录或解锁标识会被拒绝。导入后重新构建静态资源即可，未提供玩家上传入口。

```sh
npm run pack -- ./incoming/next-village --check
npm run pack -- ./incoming/next-village --locked
npm run build
```

现有包全部开放。`requiresUnlock` 或 `access.json` 中的 `locked` 可隐藏街巷、精细模型和直飞入口，基础地形允许自由经过。`unlocked` 或加载时传给 `loadRegions(grants)` 的玩家授权优先。要做付费内容，仍需在服务器验证权益、保护资源地址。现有静态文件可以直接下载，客户端开关只适合玩法原型。

## 共享世界与运行成本

打开页面后会自动进入同一片大理天空。右上角「X 人在玩」包含自己，点开按页列出其他玩家的游戏地点。点「去找他」会飞到对方附近，能安全降落时将在街上会合。若玩家正在快速移动，可能抵达他刚刚经过的地方。2 公里内可选择持续跟随，转向、使用飞行控制键或选择目的地即可接管。切到「独自飞行」会断开连接，当前浏览器记住该选择。恢复联机时重新分配临时身份。只共享游戏内的位置、移动状态和外观 ID，无需账号，也不申请设备定位权限。

| 与旅人的距离 | 显示方式 | 移动时的目标更新间隔 |
| --- | --- | --- |
| 300 米内 | 近景精灵、名字和地图标记 | 0.2 秒 |
| 300 米到 2 公里 | 精灵、名字和地图标记 | 0.8 秒 |
| 2 到 5 公里 | 仅有精灵，位置取整到 25 米 | 2 秒 |
| 超过 5 公里 | 不交换彼此的位置 | 同区有其他玩家时仍会向服务端低频报告移动，用于发现相遇 |

- `shared/flight.ts` 定义游戏坐标、网格、距离和数据校验。`src/sky.ts` 根据飞行位置自动订阅 16 公里的方格。古城初始只需一条位置连接，边缘最多同时连接四格。各格有独立的 Cloudflare Durable Object。只有所在格向其他旅人发布自己的位置，周边格接收低频观察位置。跨格用同一临时身份及序号去重，离开时短暂保留 420 毫秒以容纳网络延迟。
- 每格为每位观察者选取最多 24 位最近的旅人，浏览器合并各格后仍最多显示 24 位。近景高细节模型最多 4 个，屏幕上最多 6 个同伴标签。
- 联机后每个页面另开一条可休眠的 `/api/online` 连接。全服计数按临时身份去重，跨格不增加人数，同一人分开打开的页面各算一个会话。常态只推人数，短时间内的加入和离开会合并。每四秒最多更新一次位置有变化的 200 米网格或区域标识。打开面板后才订阅地点列表，每页至多 32 人。点击「去找他」后按临时标识取对方的网格，接近后使用已有的分区位置同步。心跳自动应答，目录中断不影响附近同步。
- `worker/index.ts` 使用[可休眠的 WebSocket](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)。无常驻模拟循环、定时轮询和轨迹数据库。每条连接只保留最新状态，心跳自动应答。初次连接或切区时发送位置，独处且不切区时停止持续上报，有人进入后先更新位置再显示。静止时抑制重复消息，切到后台 30 秒后断开，回到前台自动连接。
- 地图和音频由 [Workers 静态资源](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)提供。成本取决于连接数、入站消息、活跃时长等，参见 [Durable Objects 计费](https://developers.cloudflare.com/durable-objects/platform/pricing/)。多人聚集时仍需在格内做距离计算。公开上线前应做热点压测、设置预算告警和入口限流。当前服务校验同源握手、坐标和包体，每条连接每秒最多接受 12 条业务消息。

## 测试

`npm test` 检查湖岸坐标往返、20 段道路、触控、精灵造型与移动、起降、巡航与地标飞行、手动接管、地形安全间距、建筑几何、解锁策略、声音、跟随、跨区去重和位置发送频率。运行本地服务后，另开终端执行 `npm run test:world` 验证贴地与飞行状态、外观 ID 的同步、真实 WebSocket 握手、空闲唤醒、分级可见、跨区、离线和 28 个连接下的可见人数。可设置 `SECOND_ORIGIN` 为局域网预览地址来验证双端互通。执行 `npm run check:deploy` 生成类型、构建网页并做 Wrangler 打包预检，不上传。
