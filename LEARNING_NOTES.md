# Báo cáo học tập: Keycloak SSO & OAuth2/OIDC

Ghi chú tổng hợp từ buổi thực hành xây dựng SSO cho 2 app (Calculator + Snake Game) qua Keycloak, kèm các thí nghiệm thực tế để kiểm chứng lý thuyết thay vì chỉ đọc suông.

## Nguồn tham khảo chuẩn

| Chủ đề | RFC / Spec |
|---|---|
| Authorization Code Grant | [RFC 6749 §4.1](https://datatracker.ietf.org/doc/html/rfc6749#section-4.1) |
| PKCE | [RFC 7636](https://datatracker.ietf.org/doc/html/rfc7636) |
| OpenID Connect Core | [openid-connect-core-1_0](https://openid.net/specs/openid-connect-core-1_0.html) |
| JWT | [RFC 7519](https://datatracker.ietf.org/doc/html/rfc7519) |
| JWK / JWKS | [RFC 7517](https://datatracker.ietf.org/doc/html/rfc7517) |
| Refresh Token Grant | [RFC 6749 §6](https://datatracker.ietf.org/doc/html/rfc6749#section-6) |
| Token Introspection | [RFC 7662](https://datatracker.ietf.org/doc/html/rfc7662) |
| RP-Initiated Logout | [openid-connect-rpinitiated-1_0](https://openid.net/specs/openid-connect-rpinitiated-1_0.html) |
| Keycloak JS Adapter | [keycloak.org/securing-apps/javascript-adapter](https://www.keycloak.org/securing-apps/javascript-adapter) |

---

## 1. Realm, Client, và mô hình 2 app

- **Realm** = 1 domain bảo mật độc lập (user, client, role riêng). Không dùng `master` (chỉ để quản trị Keycloak) cho user thật — tạo riêng realm `learning`.
- **Client** = 1 ứng dụng được phép xác thực qua realm. Có 2 kiểu dùng trong dự án:
  - **Public SPA client** (`calculator-frontend`, `snake-frontend`) — không giữ được secret (code chạy trên browser), bắt buộc dùng PKCE.
  - **Resource-only client** (`calculator-backend`, `snake-backend`) — không tự đăng nhập, tồn tại chỉ để làm "đích" cho claim `aud` trong token, giúp backend phân biệt token của app nào.
- Mỗi frontend client có 1 **Audience Mapper** gắn thêm client backend tương ứng vào claim `aud` của token — nhờ vậy `calculator-backend` không chấp nhận được token phát cho `snake-frontend` (đã test: sai `aud` → `401`).

## 2. PKCE là gì

**Proof Key for Code Exchange** ([RFC 7636](https://datatracker.ietf.org/doc/html/rfc7636)) — chống việc *authorization code* bị đánh cắp giữa đường, dành cho client không giữ được secret an toàn (SPA).

> **SPA (Single Page Application)** — app chỉ load 1 trang HTML lúc đầu, sau đó mọi thao tác đều do JS xử lý ngay trên trình duyệt, không reload lại trang từ server (`calculator-app`, `snake-game-app` đều là SPA). Vì code chạy thẳng trên máy user, ai cũng đọc được source qua DevTools → **không giữ bí mật (`client_secret`) an toàn được** → đây là lý do bắt buộc cần PKCE.

Cơ chế:
1. Trước khi redirect, SPA tự tạo `code_verifier` (bí mật, giữ trong bộ nhớ tab)
2. Gửi `code_challenge = SHA256(code_verifier)` kèm request `/auth`
3. Lúc đổi `code` lấy token, phải gửi kèm `code_verifier` gốc
4. Keycloak tự hash lại, so với `code_challenge` đã lưu — khớp mới cấp token

→ Kẻ chặn được `code` vẫn vô dụng vì không có `code_verifier`.

## 3. Luồng Login — Authorization Code + PKCE

```
User → App → GET /auth (redirect, kèm code_challenge)
Keycloak → hiện form login (nếu chưa có SSO session)
User → nhập username/password
Keycloak → tạo SSO session, set cookie, redirect về App kèm code
App → POST /token { code, code_verifier } → Keycloak
Keycloak → trả access_token + refresh_token + id_token
App → gọi API backend, đính kèm Authorization: Bearer <access_token>
Backend → tự verify chữ ký (JWKS), trả kết quả
```

Đã verify **thật** bằng Playwright: login → tính `12 × 4 = 48` qua backend, không lỗi console.

## 4. SSO giữa 2 app — cùng 1 session

Mở app 1 (Calculator), login bình thường. Mở app 2 (Snake, client khác hẳn) trong **cùng trình duyệt** → **không hiện form login**, tự động đăng nhập luôn.

**Vì sao:** Keycloak set cookie session (`AUTH_SESSION_ID`, `KEYCLOAK_IDENTITY` — `HttpOnly`) trên chính origin của nó (`localhost:8081`). App 2 redirect `/auth`, Keycloak thấy cookie hợp lệ → cấp code ngay, không cần hỏi lại mật khẩu. Mỗi app vẫn có access/refresh token **riêng**, `aud` **riêng** — chỉ **session** là dùng chung.

## 5. Logout — 1 hành động, chết cả 2 app

Logout gọi `GET /logout` (end_session_endpoint) → Keycloak xoá session gốc → **mọi refresh token gắn với session đó chết theo**, dù có bao nhiêu app đang dùng chung. App còn lại chỉ phát hiện ra khi:
- `checkLoginIframe` (mặc định bật trong `keycloak-js`, tự poll ~5s để phát hiện session lệch — kể cả khi tab đang nằm nền, không cần focus, chỉ bị trình duyệt throttle chậm lại)
- hoặc vòng lặp refresh nền tự viết (`setInterval`) khi tới lượt refresh, thất bại vì session đã chết

---

## 6. Ba tầng: Access Token — Refresh Token — Session

Không nấc nào thay được nấc nào — mỗi tầng giải quyết đúng 1 vấn đề:

| Tầng | Vai trò | Sống ở đâu | Thu hồi được? |
|---|---|---|---|
| **Access Token** | Chứng minh danh tính mỗi lần gọi API | JWT, tự verify chữ ký (RS256) cục bộ | ❌ Không — chỉ tự hết hạn |
| **Refresh Token** | Đổi lấy access token mới mà không cần đăng nhập lại | JWT (HS512), nhưng **bắt buộc tra session** mỗi lần dùng | ✅ Có — qua session |
| **Session** (`sid`) | Nguồn sự thật duy nhất — "user này có đang đăng nhập không" | Lưu ở Keycloak (Infinispan + Postgres) | — chính nó là thứ bị xoá để thu hồi mọi thứ |

### Vì sao Access Token không thu hồi được

Backend (`auth.py`) verify **hoàn toàn cục bộ**: lấy public key qua JWKS (`/realms/learning/protocol/openid-connect/certs`, cache RAM 5 phút), verify chữ ký + `exp`/`iss`/`aud` — **không hỏi lại Keycloak**. Vì vậy Keycloak có xoá session, access token cũ **vẫn còn hiệu lực tới khi tự hết hạn**.

**Đã chứng minh thật:** đổi mật khẩu (tick "Sign out from other devices") ở trình duyệt A → session trình duyệt B chết → nhưng đem **đúng access token cũ** của B gọi thẳng API → vẫn `200`, vẫn insert được điểm. Dùng Introspection Endpoint thay verify local thì kết quả đổi thành `active: false` ngay lập tức — nhưng đánh đổi: chậm hơn (network round-trip mỗi request), dồn tải lên Keycloak, biến Keycloak thành single point of failure cho toàn bộ traffic chứ không chỉ login.

### Vì sao Refresh Token thu hồi được — dù cũng là JWT

**Insight quan trọng nhất buổi học:** JWT không đồng nghĩa với "stateless" — stateless hay không phụ thuộc **cách verify**, không phải định dạng token.

- Refresh token chỉ được dùng ở **một chỗ duy nhất**: gửi tới chính Keycloak (`POST /token`, `grant_type=refresh_token`) — không bao giờ gửi cho backend API.
- Vì luôn đi qua Keycloak, Keycloak luôn có cơ hội tra `sid` trong session store **trước khi** cấp token mới. Session chết → `invalid_grant "Session not active"` (gặp lỗi này nhiều lần với chính `kcadm` của mình khi phiên admin hết hạn).
- Refresh token dùng chữ ký **HS512 (khoá đối xứng)** — chỉ Keycloak giữ khoá bí mật này, không public qua JWKS như RS256 của access token. Nên **về mặt mật mã học**, không backend nào khác verify được nó dù có muốn — không chỉ là quy ước.

---

## 7. Cấu trúc DB thật của session (Postgres)

Query trực tiếp Postgres phía sau Keycloak, thấy quan hệ 1-nhiều:

```
offline_user_session (1 dòng / session)
  user_session_id = "sid"  ← đúng claim sid thấy trong mọi token
  user_id, realm_id, last_session_refresh, data (IP, device, state)
         │
         │  1 session → N client (đây là cơ chế SSO!)
         ▼
offline_client_session (N dòng / session, 1 dòng / client đã login)
  user_session_id = FK trỏ về session cha
  client_id, data (redirect_uri, code_challenge, scope...)
```

- `offline_flag='0'` = session thường (Keycloak 26 mới persist cả session thường vào DB, không chỉ offline session thật); `'1'` mới là offline session (scope `offline_access`).
- **Access token không hề được lưu trong DB** — chỉ metadata của session. Đúng tinh thần "access token tự chứa đủ thông tin, không cần Keycloak nhớ nó".
- `last_session_refresh` là cột dùng để tính `ssoSessionIdleTimeout`.

## 8. Token nằm ở đâu trong trình duyệt

Kiểm tra thật (`localStorage`, `sessionStorage`, cookies) sau khi login:

| Nơi lưu | Access/Refresh token? | Ghi xuống đĩa? | Sống qua F5? | Sống qua đóng tab? |
|---|---|---|---|---|
| Biến JS (`keycloak.token`) | ✅ Đây | ❌ Chỉ RAM | ❌ Mất | ❌ Mất |
| `localStorage` / `sessionStorage` | ❌ Không dùng | — | — | — |
| Cookie `AUTH_SESSION_ID`, `KEYCLOAK_IDENTITY` | Session Keycloak, không phải token | ❌ Session cookie | ✅ | ✅ |
| Cookie `KEYCLOAK_SESSION` | ID phiên, không phải token | ✅ Có `expires` | ✅ | ✅ |

→ F5 xoá sạch cả access lẫn refresh token khỏi bộ nhớ — mỗi lần reload phải xin **cặp token hoàn toàn mới** qua `/auth`, dựa vào cookie Keycloak để không phải hiện lại form login.

## 9. Cơ chế tự động làm mới token

```js
// main.tsx — vòng lặp nền
setInterval(() => {
  keycloak.updateToken(30).catch(() => keycloak.login())
}, 20000)

// App.tsx — ngay trước mỗi API call
await keycloak.updateToken(10)
```

`updateToken(minValidity)`:
- Check cục bộ: `tokenParsed.exp - now + timeSkew < minValidity` → mới refresh, không thì bỏ qua (không network call)
- `timeSkew` bù trừ lệch giờ giữa máy client và Keycloak
- Nhiều lệnh gọi chồng nhau trong lúc 1 refresh đang chạy → dùng chung 1 Promise, không bắn nhiều request cùng lúc

**Request refresh thật** (bắt được từ network):
```
POST /realms/learning/protocol/openid-connect/token
grant_type=refresh_token&refresh_token=...&client_id=calculator-frontend
```
Không cần `client_secret` (public client) — refresh_token tự nó là bằng chứng duy nhất.

**Mỗi lần refresh** → Keycloak trả về **CẢ 2**: access token mới lẫn refresh token mới (dù cũ chưa hết hạn) — và **reset đồng hồ idle timeout của session về 0**. Đây là lý do dùng app liên tục có thể ở lâu hơn hẳn mốc idle timeout, tới khi chạm trần tuyệt đối (`ssoSessionMaxLifespan`).

## 10. Các mốc thời gian — nơi cấu hình & giá trị chuẩn

| Setting | Vị trí (Admin Console) | Giá trị chuẩn | Ý nghĩa |
|---|---|---|---|
| Access Token Lifespan | Realm settings → **Tokens** | 300s (5 phút) | Access token sống bao lâu |
| SSO Session Idle | Realm settings → **Sessions** | 1800s (30 phút) | Ngồi yên bao lâu thì session chết |
| SSO Session Max | Realm settings → **Sessions** | 36000s (10 tiếng) | Trần tuyệt đối, dùng liên tục vẫn chết |

Refresh token **không có lifespan riêng** — nó thừa hưởng thẳng từ 2 mốc Session (vì `Client Session Idle/Max` đang để `0` = inherit).

**FB/hệ thống lớn "nhớ" cả năm không phải nhờ kéo dài mấy số này** — mà dùng cơ chế riêng: **Remember Me** (`ssoSessionIdleTimeoutRememberMe`/`MaxRememberMe`, 2 field đang tắt) hoặc **offline token** (`offlineSessionIdleTimeout` — mặc định sẵn 30 ngày trong realm này), kết hợp thêm khả năng revoke theo thiết bị + phát hiện bất thường mà token dài hạn tự nó không có.

## 11. Đăng ký tài khoản & đổi mật khẩu

Không code UI riêng — để Keycloak host toàn bộ (SPA/backend không bao giờ chạm mật khẩu thật):

- Bật `registrationAllowed=true`, `resetPasswordAllowed=true` (Realm settings → Login) → link "Register"/"Forgot Password?" tự xuất hiện trên form login
- Nút "Change password" trong app → `keycloak.login({ action: 'UPDATE_PASSWORD' })` → redirect qua trang đổi mật khẩu hosted bởi Keycloak

**"Sign out from other devices"** (tick sẵn mặc định khi đổi mật khẩu) → giết session của **mọi thiết bị khác** ngay lập tức, nhưng **không** thu hồi access token đang cầm sẵn ở các thiết bị đó (đã test thật, xem mục 6).

## 12. Refresh Token Rotation

Realm setting `revokeRefreshToken` (đang `false`):

| Giá trị | Refresh token cũ sau khi dùng 1 lần |
|---|---|
| `false` (hiện tại) | Vẫn dùng lại được — FE có thể "giữ nguyên refresh token cũ", chỉ lấy access token mới, không sai |
| `true` | Cũ bị vô hiệu ngay khi có cái mới thay thế (rotation + reuse detection) — bắt buộc FE phải luôn cập nhật refresh token mới nhất |

Đánh đổi: `false` đơn giản hơn nhưng mất khả năng phát hiện refresh token bị đánh cắp; `true` phức tạp hơn nhưng có tín hiệu cảnh báo khi 1 refresh token bị dùng trùng lặp bất thường.

## 13. Vá lỗ hổng "access token không thu hồi tức thời" — nếu cần

Không áp dụng đại trà (quá đắt — chậm + dồn tải Keycloak + biến nó thành single point of failure), chỉ cần cho tình huống hiếm-nhưng-nặng (tài khoản bị xâm nhập):

1. **Admin chủ động revoke session ngay** khi nghi ngờ — không đợi user tự đổi mật khẩu (`kcadm.sh delete users/<id>/sessions`)
2. **Denylist nhẹ qua Redis** — verify local như cũ + thêm 1 lookup cực nhanh (~1ms) kiểm tra `sid` có bị revoke gần đây không, TTL entry = đúng bằng access token lifespan
3. **Introspection có chọn lọc** — chỉ cho hành động rủi ro cao (đổi mật khẩu, thanh toán), không áp cho mọi API
4. **Rút ngắn Access Token Lifespan** riêng cho client/hệ thống nhạy cảm

## 14. Session bị xoá theo `user_id`, không phải theo `sid`

Query thật DB cho `testuser123` (tài khoản tự đăng ký qua nút "Register" — xác nhận tính năng hoạt động) cho thấy: đổi mật khẩu (tick "Sign out from other devices") **không "giữ lại" session của thiết bị đang thao tác** — nó xoá **sạch mọi session của `user_id` đó, kể cả thiết bị hiện tại**, sau đó cấp **session hoàn toàn mới** (sid mới) cho thiết bị vừa đổi mật khẩu, vì hoàn tất `UPDATE_PASSWORD` tự nó là 1 sự kiện xác thực mới.

```
Session cũ (sid A, 2 client) → biến mất hoàn toàn khỏi offline_user_session
Session mới (sid B, 1 client) → tạo ~3 phút sau, đúng lúc đổi mật khẩu xong
```

Cơ chế backend tương ứng: `DELETE ... WHERE user_id = ?` (không phải lặp xoá từng `sid`) — khớp với chính lệnh Admin API dùng để force-revoke thủ công:
```bash
kcadm.sh delete users/<user_id>/sessions -r learning
```
Endpoint này nhận `user_id`, không nhận `sid` — vì 1 user có thể có nhiều session cùng lúc (nhiều thiết bị), phải tra theo `user_id` mới xoá được hết.

## 15. Client Backend vs Client Frontend — ai thật sự cần tồn tại

Thử xoá hẳn `snake-backend` (client audience-only) rồi lấy token mới — kết quả bất ngờ:

```
aud claim sau khi xoá snake-backend: ['snake-backend', 'account']   ← vẫn còn!
Gọi API /scores với token đó:        200 OK                         ← vẫn chạy bình thường
```

**Lý do:** audience mapper (`included.client.audience: "snake-backend"`) chỉ lưu 1 **chuỗi text tĩnh**, không phải tham chiếu sống tới client thật — Keycloak không kiểm tra "client tên này có tồn tại không" lúc phát token. Client `snake-backend` do đó **không bắt buộc phải tồn tại** để hệ thống chạy, chỉ cần thiết cho: hiện trong Admin Console (quản lý/audit), làm target để chọn khi tạo mapper qua UI, và tránh gõ sai chính tả chuỗi `aud` về sau.

**Ngược lại hoàn toàn với client Frontend** — thử 2 việc trên `snake-frontend`:
```
redirect_uri KHÔNG đăng ký  → 400, Keycloak chặn thẳng (chống open-redirect attack)
redirect_uri ĐÚNG đăng ký   → 302, cho qua

Tắt hẳn client (enabled=false) → trang lỗi "Client disabled" — sập toàn bộ luồng login
```
Client Frontend thật sự bị Keycloak **enforce ở mọi bước**: xác định app nào đang xin login, chặn redirect URI lạ, quyết định flow nào được chạy (`standardFlowEnabled`...), bắt buộc PKCE, cấp CORS đúng origin (`webOrigins`), và gắn `azp` vào token (được so khớp lại mỗi lần refresh). Xoá/tắt nó là sập hẳn — không có đường vòng.

## 16. Backend verify token mà không cần bất kỳ credential nào

`calculator-backend` xác nhận đang `publicClient: true`, **không giữ secret nào** (`client-secret` endpoint trả về rỗng). Vậy mà backend FastAPI vẫn verify token bình thường — vì 2 bước verify trong `auth.py` không hề đụng tới danh tính/secret của `calculator-backend`:

```python
response = httpx.get(JWKS_URL)                          # không Authorization header
claims = jwt.decode(token, key, audience="calculator-backend", ...)  # so sánh chuỗi text
```

Điểm mấu chốt: **"cầm public key" và "có credential/danh tính" là 2 chuyện khác nhau**. Backend *có* giữ 1 bản sao public key trong RAM (JWKS cache), nhưng key đó không phải "của riêng" `calculator-backend` — nó là key ký chung của **cả realm `learning`**, ai curl đúng URL cũng lấy được y hệt, không phân biệt "ai đang hỏi". Backend hoàn toàn ẩn danh với Keycloak: chưa từng "đăng nhập" hay chứng minh mình là ai — chỉ đọc 1 tài nguyên công khai rồi tự kiểm tra toán học.

## 17. Client authentication (public vs confidential) — bật ở đâu, khi nào

Admin Console → **Clients → (chọn client) → Settings → "Client authentication"** (toggle On/Off):
- **Off** = `publicClient: true` — không secret, dùng PKCE
- **On** = `publicClient: false` — bắt buộc gửi `client_secret` khi gọi `/token`

**Quy tắc bắt buộc:** SPA (`calculator-frontend`, `snake-frontend`) phải **luôn Off** — bật On sẽ buộc phải nhét `client_secret` vào code JS chạy trên trình duyệt, mà bundle JS ai cũng đọc được (đã bàn ở mục SPA/PKCE) → secret không còn bí mật, chỉ thêm rắc rối, không tăng bảo mật thật.

**Chỉ bật On cho client chạy phía server** — ví dụ tạm bật cho `calculator-backend` lúc test Introspection Endpoint (endpoint đó bắt buộc bên gọi phải xác thực bằng `client_id` + `client_secret`, vì là API nhạy cảm) — xong việc tắt lại Off, xoá secret đã tạo, khôi phục nguyên trạng resource-only client.

## 18. Kích thước thật của DB Keycloak

Postgres phía sau Keycloak có **87 bảng**, nhưng project này chỉ thật sự "đụng" tới ~13 bảng qua các thao tác đã làm (`realm`, `client*`, `redirect_uris`, `web_origins`, `protocol_mapper*`, `user_entity`, `credential`, `offline_user_session`, `offline_client_session`...). ~18 bảng khác được **Keycloak tự bootstrap sẵn** cho mọi realm mới (default authentication flow, default role...), không phải do mình tạo. **56 bảng còn lại hoàn toàn rỗng** — thuộc các tính năng chưa dùng tới: Identity Provider liên kết (login qua Google/Facebook), Authorization Services/UMA (policy-based access control), User Federation (LDAP/AD), Organizations (multi-tenancy), SAML...

---

## Kết luận — điều quan trọng nhất rút ra được

1. **JWT ≠ stateless mặc định** — stateless là lựa chọn về cách verify (access token), không phải bản chất định dạng. Refresh token cùng là JWT nhưng verify stateful (phải tra session), nên thu hồi được.
2. **3 tầng access/refresh/session giải quyết 3 bài toán độc lập**: hiệu năng, tiện lợi (không cần đăng nhập lại liên tục), và điểm quản lý tập trung cho revoke + SSO — bỏ tầng nào cũng mất đúng khả năng của tầng đó, không tầng nào thừa.
3. **Không có giải pháp "đúng nhất tuyệt đối"** — mọi lựa chọn (stateless vs stateful, rotation vs không, verify local vs introspect) đều là đánh đổi tốc độ/tải hệ thống lấy khả năng kiểm soát/thu hồi tức thời. Chọn mức đánh đổi theo đúng mức rủi ro thực tế của hệ thống, không áp 1 công thức cho tất cả.
4. **Không phải mọi "client" trong Keycloak đều được enforce như nhau** — client Frontend bị kiểm tra chặt ở mọi bước (redirect URI, flow, PKCE), còn client Backend (audience-only) thực chất chỉ là 1 cái tên/nhãn, xoá đi hệ thống vẫn chạy. Hiểu đúng vai trò từng client giúp biết chỗ nào thật sự là lớp bảo vệ, chỗ nào chỉ là quy ước tổ chức code.
