# 云上大理 · 第三方素材与许可

核对日期为 2026 年 12 月 15 日，范围包括网页版源码、`public/`、构建后的 `dist/`、Worker 导入项。网页内可从帮助或探索地图打开[完整署名](public/credits.txt)。以下路径相对于 `flight/`。

**授权边界**　根目录的 [MIT 许可证](../LICENSE)适用于本项目的原创程序代码及配套技术文档。独立的美术、生成图片、音乐、录音、模型、标志和数据文件不随程序代码按 MIT 授权。下文列出第三方内容及其适用条款。对未另行标注开放许可的独立素材，本项目不额外授予再分发许可。

## 街景与模型

感谢 w1379 和 [Edinburgh Through the Lens](https://github.com/w1379/Edinburgh-Through-the-Lens) 的贡献者。核对采用实际改编时的[版本 71a5a3d 的授权清单](https://github.com/w1379/Edinburgh-Through-the-Lens/blob/71a5a3d8fbad95aceff3ff4936ea2b9edc72057f/THIRD_PARTY.md)。

| 内容 | 来源与处理 | 再分发时保留 |
| --- | --- | --- |
| `public/world/promenade/scene.bin` 中的 Hatchback、Saloon、Van、bike | 用原项目脚本生成，三角化、重新打包，调整材质、配色和动画。网格目录见 [meshes.json](src/shore/meshes.json) | [CC BY 4.0](public/licenses/CC-BY-4.0.txt) 的作者、来源、许可链接和改动说明已写入[街景署名](public/world/promenade/credits.txt)。单独分享模型、含模型的场景或成片时也请附上相应署名 |
| 爱丁堡的程序与文档文字 | 街景制作过程使用上游脚本和着色器，游戏分发转换后的模型 | 复制上游实质性代码时附[原项目 MIT 声明](public/licenses/Edinburgh-MIT.txt) |
| 天空、树叶、树皮、墙面、石材、木材和铺装 | `azure.jpg`、`gold.jpg` 及街景的五张 WebP 来自 [Poly Haven](https://polyhaven.com/license)，经过裁切、调色或拼图。各素材链接见两份署名 | 下载的资产按 CC0 提供。网站文案、预览图及品牌标识另计 |
| 精灵、居民、牌坊和程序纹理 | 小洱和竹帽居民见 [actors](src/actors)，喜洲 `arch.glb` 由 [stone-arch.mjs](tools/stone-arch.mjs) 生成。树冠、云层和细节纹理由本地脚本生成 | 这些内容单独管理，爱丁堡的 CC BY 4.0 授权仅覆盖其对应作品 |
| 开场插画与街景天空 | `first-flight.webp` 和 `world/promenade/sky.png` 使用 OpenAI 图像工具生成，前者转换为 WebP，后者沿用街景样片的天空 | 两张插画不在代码的 MIT 许可范围内。参阅生成工具的[适用条款](https://openai.com/policies/terms-of-use/)，另行使用时请核对相关权利。 |

## 地图和高程

**© OpenStreetMap contributors**　[版权说明](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) · [游戏署名指引](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines#Computer_games_and_simulations)

云南数据取自 [Geofabrik](https://download.geofabrik.de/asia/china/yunnan.html)，快照为 2026-12-13 21:20:59 UTC。路网、建筑轮廓、地点和结合这些数据生成的街区衍生数据库按 ODbL 1.0 提供。该许可允许商业使用，要求保留署名、许可和适用的同许可共享条件。游戏程序、独立模型和音乐各有自己的授权范围。

从[区域索引](public/world/regions/index.json)读取 `packs`。在发布站点上，以下路径相对于 `credits.txt`，可直接下载。以[大理古城](public/world/regions/old-town/region.json)为例，将 `<id>` 替换为 `old-town`。其他街区相同。洱海环线仅有航线配置。

| 文件 | 内容 |
| --- | --- |
| `world/regions/<id>/region.json` | 区域配置、地理要素和导览。街区的 `mapDatabase` 记录来源和数据库许可 |
| `world/regions/<id>/streets.json` | 道路、水体、绿地、地点、商户和街区索引 |
| `world/regions/<id>/town.bin` | gzip 压缩的 UTF-8 JSON。包含测绘轮廓和推断布局，坐标转换见[站点署名](public/credits.txt) |
| `world/regions/<id>/lanes.jpg` | 以路网和地表绘制的街区贴图 |

公开使用修改过的数据库或其生成的地图时，保留免费、机器可读的数据库下载，或提供满足 [ODbL 第 4.6 条](https://opendatacommons.org/licenses/odbl/1-0/) 的完整变更文件或重建方法。后续增加解锁玩法时，仍需为相应数据保留获取途径。独立的模型与额外玩法可分开交付。

| 地表来源 | 关联文件与改动 | 署名 |
| --- | --- | --- |
| [Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) | `terrain.bin`、`relief.jpg`、`shade.jpg` 和综合地表。投影到 UTM 47N，按 48 米重采样并修正水岸 | 保留 [credits.txt](public/credits.txt) 中的 WorldDEM-30 修改版声明 |
| [Sentinel-2 L2A](https://registry.opendata.aws/sentinel-2-l2a-cogs/) | `S2B_47RPJ_20261025_1_L2A` 的真彩色、绿光和近红外波段，用于 `aerial.jpg`、`shore.png`、`habitat.png`、`places.bin`、`chart.jpg` 及部分街区水岸。部分图层与高程共同计算 | 按[官方声明](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice)保留修改标记和数据年份。更换影像时更新年份 |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | `scene.bin` 保留的旧远景高程。游戏远山使用当前全图地形 | 本区域使用的全球高程来源见 [Tilezen 归属说明](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)，保留 USGS 鸣谢 |

导览参考网页、街景截图、雪山新闻照片用于观察和校对。高德地图入口是外部搜索。未在本次网页发布包中发现参考网页的原图、第三方地图截图或高德瓦片。

## 声音

`street.mp3` 和 `water.mp3` 是本作编写的两首曲子，钢琴采样来自 Alexander Holm 的 [Salamander Grand Piano V2](https://github.com/Tonejs/audio/blob/master/salamander/README)，按 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 使用。采样做了变调、剪辑、滤波、混响和混音。单独分发含采样的音轨请保留曲目说明、采样作者、出处、改动与许可链接。该采样授权不代表整首曲子的授权。环境音 `garden.mp3`、`ripples.mp3` 由 [score.py](tools/score.py) 合成。

## 网页运行库

右上角的仓库链接使用 [GitHub 官方 Invertocat 黑色标志](https://brand.github.com/foundations/logo)，文件为 [github-mark.svg](src/github-mark.svg)。该标志归 GitHub 所有，仅用于链接到 GitHub 上的项目，不属于游戏的原创美术或代码授权范围。

| 实际分发内容 | 许可与证据 |
| --- | --- |
| [Three.js 0.180.0](https://github.com/mrdoob/three.js/tree/r180) | [MIT 全文](public/credits.txt)。内部使用的 [Earcut 3.0.1](https://github.com/mapbox/earcut/tree/v3.0.1) 另附 ISC 声明 |
| [Rapier 3D 0.12.0](https://github.com/dimforge/rapier.js/tree/98015b1871f4da6ba320f9ec6f34fe34367b088b) | [Apache-2.0 全文](public/licenses/Apache-2.0.txt)及 [Rust 依赖声明](public/licenses/rapier-deps.txt)。浏览器包压缩合并了 JS，内嵌的 WASM 与 npm 包一致 |
| Vite 预加载代码、Rapier 内嵌的 base64-js 和 tslib | [浏览器附加声明](public/licenses/browser.txt)。base64-js 与 1.5.1 的源码逐字匹配，tslib 的声明取自 Rapier 的源码映射 |

**版本核对**　Rapier 的 [Cargo.lock](https://github.com/dimforge/rapier.js/blob/98015b1871f4da6ba320f9ec6f34fe34367b088b/Cargo.lock) 使用 `nalgebra 0.32.3`。该版本的[包清单](https://docs.rs/crate/nalgebra/0.32.3/source/Cargo.toml.orig) 写着 BSD-3-Clause，随包 [LICENSE](https://docs.rs/crate/nalgebra/0.32.3/source/LICENSE) 和 [README](https://docs.rs/crate/nalgebra/0.32.3/source/README.md) 指向 Apache-2.0。上游已合并[修正元数据的 PR #1308](https://github.com/dimforge/nalgebra/pull/1308)。本清单按随包文件保留 Apache-2.0 全文和版权信息。

实际 WASM 中还识别出上游锁文件未列出的 `hashbrown 0.14.2`，已另计入声明。锁文件有助于追溯依赖，无法证明预编译二进制中每个模块的组成。升级 Rapier 时需重新检查源码映射和 WASM。

## 发布范围与复查

1. 在 `flight/` 执行 `npm ci`、`npm run check:licenses` 和 `npm run build`。构建后会检查许可文件、版本、入口及各街区的数据文件。新增有街区的区域包时，在 `region.json` 顶层提供 `mapDatabase.attribution`、`source`、`license`，并把对应署名与许可写入 `public/credits.txt`。自动检查只能验证已知声明，新增素材仍需核对来源。
2. 分发静态游戏时保留整个 `dist/`。更新素材或依赖后重新构建。Worker 代码使用 Cloudflare 提供的运行时。锁文件中的 Sharp/libvips 属于开发依赖，未在当前浏览器或 Worker 的运行导入中发现它们。打包开发环境或容器时另行核对。
3. 本仓库仅包含网页游戏。制作街景使用的独立 Blender 工程、系统字体、建模环境和下载缓存未随游戏发布。
