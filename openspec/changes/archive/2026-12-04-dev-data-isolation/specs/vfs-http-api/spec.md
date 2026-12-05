## MODIFIED Requirements

### Requirement: 服务状态端点
VFS Service 必须 (SHALL) 提供服务状态 HTTP 端点。

#### Scenario: 健康检查
- **WHEN** 客户端请求 `GET /health`
- **THEN** 系统必须 (SHALL) 返回 200 OK
- **AND** 系统必须 (SHALL) 返回 `{ "status": "ok", "version": "<version>", "profile": "<kind>", "workspacePath": "<path>" }`

#### Scenario: 服务信息
- **WHEN** 客户端请求 `GET /`
- **THEN** 系统必须 (SHALL) 返回服务信息
- **AND** 系统必须 (SHALL) 包含：
  - `name`: 服务名称
  - `version`: 版本号
  - `profile`: 当前数据 profile
  - `websocketPort`: WebSocket 端口
  - `workspacePath`: 工作空间路径

## ADDED Requirements

### Requirement: HTTP profile gate

The VFS HTTP server SHALL reject data-writing requests that declare a different data profile than the server. Health and service-info requests SHALL remain readable without a profile declaration, but SHALL always report the server profile.

#### Scenario: Upload declares matching profile
- **WHEN** a client sends `POST /upload` with `X-BMR-Profile` equal to the server profile
- **THEN** the upload SHALL proceed through the existing streaming path

#### Scenario: Upload declares a different profile
- **WHEN** a client sends `POST /upload` with `X-BMR-Profile` that does not equal the server profile, or without the header
- **THEN** the server SHALL respond `403`
- **AND** it SHALL NOT create a temporary file, blob, thumbnail, or metadata row

#### Scenario: CORS allows the profile header
- **WHEN** a client sends `OPTIONS /upload`
- **THEN** `Access-Control-Allow-Headers` SHALL include `X-BMR-Profile` in addition to the existing upload headers

#### Scenario: Uploads are profile-scoped by port and handshake
- **WHEN** a development client is configured
- **THEN** its upload base URL SHALL point at the development HTTP port
- **AND** a mismatch against any other profile's server SHALL be rejected as above
