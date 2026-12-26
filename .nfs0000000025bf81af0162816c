# 小学英语背单词 - 星图汇

人教版 PEP 小学英语背单词站点应用：三至六年级分册词表，单词卡片学习、标准美音发音、选择/听写/拼写测验、收藏与错词本、学习统计。

纯静态离线 H5 应用，无后端、无外部依赖，学习记录保存在浏览器本地。

## 部署

- Cloudflare Pages：`wrangler pages deploy . --project-name dippermap-words --branch main`
- GitHub Pages：从 main 分支发布

## 目录

- `index.html` 入口
- `assets/data.js` 内嵌词表（747 词，6 册）
- `assets/audio/` 单词发音 MP3（edge-tts en-US-JennyNeural 生成）
- `assets/audio-map.js` 单词到音频文件映射（构建期生成）
- `tools/gen_audio.py` 发音音频生成脚本

## 更新流程

任何改动先进本仓库，再从仓库部署，不直接上传托管端。
