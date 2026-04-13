# petstore-lite — Example Snapshots

_Generated from: examples/basic/petstore-lite/input/openapi.json_

---

## GET /pets
_List pets_

| Field | Value |
| --- | --- |
| operationId | `listPets` |
| method | `GET` |
| path | `/pets` |
| summary | List pets |
| auth | bearerAuth |

### Parameters

| Name | In | Required | Type | Default | Enum | Description |
| --- | --- | --- | --- | --- | --- | --- |
| `limit` | query | no | integer | — | — | — |

### Example Request

```http
GET /pets?limit=1 HTTP/1.1
Host: petstore.example.com/api
Authorization: Bearer <API_TOKEN>
```

---

## POST /pets
_Create a pet_

| Field | Value |
| --- | --- |
| operationId | `createPet` |
| method | `POST` |
| path | `/pets` |
| summary | Create a pet |
| auth | bearerAuth |

### Example Request

```http
POST /pets HTTP/1.1
Host: petstore.example.com/api
Authorization: Bearer <API_TOKEN>
Content-Type: application/json

{
  "name": "<name>",
  "tag": "<tag>"
}
```

### Example Response — 201

```http
HTTP/1.1 201 Created
Content-Type: application/json

{
  "id": "<id>",
  "name": "<name>"
}
```

