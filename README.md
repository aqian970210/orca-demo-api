# orca-demo-api

任务管理 API，用于演示 Orca 的多仓库并行工作流。零依赖，仅用 Node 标准库。

## 启动

```bash
node src/server.js
# 或指定端口
PORT=3002 node src/server.js
```

默认监听 `http://localhost:3001`。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/health` | 健康检查，返回运行时长 |
| `GET` | `/tasks` | 列出全部任务 |
| `POST` | `/tasks` | 创建任务，需 `title`，可选 `status` |
| `GET` | `/tasks/:id` | 查询单个任务 |
| `PATCH` | `/tasks/:id` | 更新 `title` 或 `status` |
| `DELETE` | `/tasks/:id` | 删除任务，成功返回 204 |

### 状态取值

`open` · `in_progress` · `done`

非法状态返回 `422`，未知任务返回 `404`。

### 示例

```bash
curl -s localhost:3001/tasks \
  -H 'content-type: application/json' \
  -d '{"title":"接通前端看板"}'

curl -s localhost:3001/tasks/<id> \
  -X PATCH -H 'content-type: application/json' \
  -d '{"status":"done"}'
```

## 测试

```bash
node --test
```

测试会把服务绑到随机端口，因此可以并行跑、不占固定端口。

## 已知限制

- 数据存在内存里，重启即清空。这是刻意的：演示聚焦在并行协作流程，而不是持久化。
- 无鉴权、无 CORS 配置。**不要直接部署到公网**。
