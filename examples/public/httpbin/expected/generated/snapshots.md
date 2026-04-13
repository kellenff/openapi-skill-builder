# httpbin — Example Snapshots

_Generated from: examples/public/httpbin/input/openapi.json_

---

## GET /get
_Echo query parameters_

| Field | Value |
| --- | --- |
| operationId | `httpGet` |
| method | `GET` |
| path | `/get` |
| summary | Echo query parameters |

### Parameters

| Name | In | Required | Type | Default | Enum | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `demo` | query | no | string | hello | — | — |

### Example Request

```http
GET /get?demo=hello HTTP/1.1
Host: httpbin.org
```

### Example Response — 200

```http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "args": "<args>",
  "url": "<url>"
}
```

