# 电影镜头收藏网站

深色放映室风格的静态电影镜头收藏网站，数据与页面完全分离，可直接部署至 GitHub Pages。

## 目录结构

```text
film-shot-archive/
├── index.html      # 网站界面与交互逻辑（无需改动）
├── shots.json      # 全部镜头数据（电影名、图片路径、标签、构图光影分析、生成提示词）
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
    "analysis": "构图与光影客观拆解……",
    "prompt": {
      "zh": "中文生成提示词（可选，适合即梦 / 可灵 / Seedance）……",
      "en": "English generation prompt (optional, for Midjourney / Flux / Sora)..."
    }
  }
```

> 说明：`prompt` 字段也支持直接写单段纯字符串 `"prompt": "..."`，或者省略不写（详情页会自动隐藏生成提示词区块）。保存并推送后网站自动生效，无需修改 `index.html`。
