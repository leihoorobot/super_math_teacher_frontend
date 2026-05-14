# Super Math Teacher Frontend

教师管理系统前端。当前使用 Vue 3 CDN 单页应用，包含登录注册、工作台、教师档案、班级管理、课程与小节、课件整理和导出 HTML 小节预览。

## 启动

```bash
python3 -m http.server 5173 --directory .
```

访问：

```text
http://127.0.0.1:5173
```

默认后端地址：

```text
http://127.0.0.1:8000/api
```

如需调整后端地址，可在浏览器控制台设置：

```js
localStorage.setItem("smt_api_base", "http://127.0.0.1:8000/api");
```
