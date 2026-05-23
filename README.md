# Super Math Teacher Frontend

教师管理系统前端。当前使用 Vue 3 CDN 单页应用，包含登录注册，以及面向老师的树状目录工作台：

- 上课：按课程树选择上课小节素材并预览 HTML。
- 备课：左侧教材树，支持新建教材、插入章节、插入课程，并查看小节 HTML。
- 设备：按年级/班级分类查看当前课程下的学生学号。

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
