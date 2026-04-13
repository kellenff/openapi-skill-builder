# petstore-complex — Example Snapshots

_Generated from: examples/advanced/petstore-complex/input/openapi.json_

---

## GET /pets/{petId}
_Get pet_

| Field | Value |
| --- | --- |
| operationId | `getPet` |
| method | `GET` |
| path | `/pets/{petId}` |
| summary | Get pet |
| auth | oauthMain, apiKeyHeader |

### Parameters

| Name | In | Required | Type | Default | Enum | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `petId` | path | yes | string/uuid | — | — | — |

### Example Request

```http
GET /pets/{petId}?petId=%3CpetId%3E HTTP/1.1
Host: complex.example.com/v1
x-api-key: <API_KEY>
```

### Example Response — 200

```http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "id": "<id>",
  "name": "<name>",
  "kind": "dog"
}
```

---

## POST /pets
_Create pet_

| Field | Value |
| --- | --- |
| operationId | `createPet` |
| method | `POST` |
| path | `/pets` |
| summary | Create pet |
| auth | oauthMain, apiKeyHeader |

### Example Request

```http
POST /pets HTTP/1.1
Host: complex.example.com/v1
x-api-key: <API_KEY>
Content-Type: application/json
```

### Example Response — 201

```http
HTTP/1.1 201 Created
Content-Type: application/json

{
  "id": "<id>",
  "name": "<name>",
  "kind": "dog"
}
```

