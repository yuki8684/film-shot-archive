# 电影镜头收藏网站

深色放映室风格的静态电影镜头收藏网站，数据与页面完全分离，可直接部署至 GitHub Pages。

## 目录结构

```text
film-shot-archive/
├── index.html      # 网站界面与交互逻辑（无需改动）
├── shots.json      # 全部镜头数据（电影名、图片路径、标签、构图光影分析）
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
    "analysis": "构图与光影客观拆解……"
  }
```

保存并推送后，网站会自动展示新镜头，无需修改 `index.html`。
