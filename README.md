# 电影镜头收藏网站

深色放映室风格的静态电影镜头收藏网站，数据与页面完全分离，可直接部署至 GitHub Pages。

## 目录结构

```text
film-shot-archive/
├── index.html      # 网站界面、镜头色卡解析与提示词在线编辑逻辑
├── shots.json      # 全部镜头数据（电影名、图片路径、标签、构图光影分析、镜头赏析、色卡数据、可选提示词）
└── images/         # 镜头原图文件夹（按 01、02…… 编号存放）
```

## 以后如何添加新镜头（只改两个地方）

1. **放原图到 `images/` 文件夹**：例如放入 `11-xin-jing-tou.jpg`。
2. **在 `shots.json` 末尾新增一条记录**（注意上一条末尾补英文逗号 `,`）：

```json
  {
    "id": "11",
    "film": "《电影名》（English Title，年份，导演）",
    "image": "images/11-xin-jing-tou.jpg",
    "tags": ["构图", "光影"],
    "analysis": "构图与光影客观拆解（景别、机位、构图几何、光源方向、明暗光比与色彩对比）……",
    "whyGood": "这个镜头为什么好（空间隐喻、情绪张力与视听调度赏析，选填）……",
    "palette": [
      { "hex": "#161B22", "ratio": 42, "name": "冷炭黑" },
      { "hex": "#405B5F", "ratio": 24, "name": "深青灰" }
    ],
    "colorNote": "冷暖对比 · 低明度暗调 · 柔和低饱和 —— 以冷炭黑与深青灰奠定主调。",
    "prompts": [
      {
        "label": "默认版本",
        "zh": "中文生成提示词（适合即梦 / 可灵 / Seedance）……",
        "en": "English generation prompt (for Midjourney / Flux / Sora)..."
      },
      {
        "label": "实测优化版",
        "zh": "另一个版本的提示词……",
        "en": ""
      }
    ]
  }
```

> 说明：`whyGood`、`palette`、`colorNote` 与 `prompts` 均为选填字段；若省略 `palette` 与 `colorNote`，网页加载图片时会自动提取 6 色色卡并生成色彩解析；若 `prompts` 为空数组，详情页会自动隐藏空的提示词面板，并在右上角保留「+ 添加提示词」入口。

## 在线编辑与同步提示词

- 在网站任意镜头详情页中，点击「编辑」可修改当前提示词，点击「+ 新增」可为同一个镜头添加多个版本的提示词。
- 修改会自动保存在当前浏览器本地；点击顶部「保存 / 同步」可：
  1. 一键导出更新后的 `shots.json`（或复制 JSON 粘贴到 GitHub 网页编辑器）；
  2. 或填入仅限本仓库写入权限的 GitHub Fine-grained Token，直接从网页一键推送更新到 GitHub Pages。
