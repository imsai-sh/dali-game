# 云上大理

沿着龙龛的石板路走到洱海边，升空越过白墙灰瓦，向西飞到苍山。你可以独自漫游，也可以在同一片天空里找到其他玩家。

[开始游戏](https://dali-game.imsai.cc/) · [玩法与开发文档](flight/README.md) · [第三方素材与许可](flight/THIRD_PARTY.md)

## 本地运行

使用 Node.js 22.12 或更高版本，在项目根目录运行以下命令。

```sh
cd flight
npm ci
npm run dev
```

打开终端显示的本地网址即可单人游玩。若要在本机体验多人联机，使用 `npm run build` 和 `npm run cf:dev`，详见[运行和预览](flight/README.md#运行和预览)。

## 开源许可

本项目的原创程序代码和配套技术文档采用 [MIT 许可证](LICENSE)。这包括浏览器客户端、多人服务端和开发工具。

地图数据库、模型、图片、音乐、录音和标志等独立素材不在上述 MIT 授权范围内。第三方内容沿用各自的许可。复用或发布游戏前请查看[素材清单与再分发说明](flight/THIRD_PARTY.md)，并保留相关署名。

## 致谢

感谢 w1379 和 [Edinburgh Through the Lens《爱丁堡之花》](https://github.com/w1379/Edinburgh-Through-the-Lens) 的贡献者分享程序化街景的制作过程。游戏中的三款汽车和自行车改编自该项目的原创模型，保留 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 署名，并对网格、材质、外观和动画作了调整。

街区道路、建筑轮廓和地点数据来自 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，相关衍生数据库按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。地形与卫星数据来自 Copernicus，纹理来自 Poly Haven，更多信息见[完整署名与数据下载说明](flight/public/credits.txt)。

游戏包含艺术化补全的街景和模拟的建筑内部，仅供游玩。
