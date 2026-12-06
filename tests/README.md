# 解码器验证说明

## 脱敏合成样本库

`samples/synthetic-samples.json` 是可长期复用的样本库：29 类格式、63 个样本，
覆盖双重验证（2FA）识别、Cookie 三种形态（JSON 数组/扁平/单键包裹、Netscape、
请求头）、Base64 包裹形态（裸串与账号卡内嵌）等全部现有格式。

全部样本均为虚构合成值，只保留格式形状与预期结果，
不含任何真实卡密、Cookie 内容或双重验证密钥。发现新格式时在此追加类别，
改版重验会自动覆盖新类别。

## 全量重验

```bash
node tests/run-samples.mjs --report tests/last-run-report.md --json tests/last-run.json
```

运行器逐类报告通过/未通过，任一样本未通过时退出码为 1；
报告含解码器文件哈希（版本指纹），便于区分新改动引入的失败与既存失败。

## 改版自动重验

`.github/workflows/decoder-regression.yml` 在解码器代码、页面或样本库改动时
自动触发：先跑 63 例回归测试，再全量跑样本库，逐类报告写入任务摘要并上传为附件。
也可手动触发（workflow_dispatch）做受控预览。
