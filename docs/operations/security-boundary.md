# 공개 저장소와 계좌 서비스 경계

2026-12-09 KST 점검. 계좌 코드가 공개되어 있다는 사실만으로 자격증명 유출을 의미하지는 않습니다. 이번 검토는 현재 추적 파일의 일부 고신뢰 자격증명 패턴, 기존 인증 경계 테스트, 분리 의존 관계를 대상으로 합니다. 전체 Git 이력과 모든 공급자의 키 형식을 검사한 결과가 아닙니다.

## 현재 패치

- `npm run check:secrets`: GitHub 토큰·일부 AWS 키 ID·PEM 개인키 패턴을 추적 파일에서 탐지합니다. 일치한 값은 로그에 출력하지 않고 파일·행·패턴 종류만 알립니다.
- Pages CI에 같은 검사를 추가합니다. 발견 시 빌드·배포 전에 실패합니다.
- 이 검사는 GitHub Secret scanning·Push protection의 대체가 아닙니다. LS 키, 계좌번호, 모든 비밀번호 및 Git 이력 전체를 포괄하지 않습니다.
- 이번 패치는 계좌 서버·실제 계좌·Cloudflare Secret을 조회하거나 변경하지 않습니다.

## GitHub 보안 설정

연결된 저장소 도구는 저장소 보안 설정의 변경 기능을 제공하지 않습니다. 조회 결과에서도 `security_and_analysis` 상태가 제공되지 않아, Secret scanning과 Push protection이 켜졌다고 판정하지 않았습니다. 브라우저에서도 비로그인 상태에서 설정 페이지가 404와 Sign in을 표시하여 상태 확인·변경을 완료하지 못했습니다. 로그인이 필요한 후속 작업으로 남깁니다.

관리 화면: [저장소 보안 설정](https://github.com/codingzoaa/market-mood-desk/settings/security_analysis)

공식 안내:

- [Secret scanning 활성화](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/detect-secret-leaks/enable-secret-scanning)
- [저장소 Push protection 활성화](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/prevent-future-leaks/enable-push-protection)
- [유출된 키의 대응](https://docs.github.com/en/code-security/concepts/secret-security/secret-leakage-risks)

Secret scanning은 발견·알림, Push protection은 지원하는 비밀값이 포함된 push의 차단 역할을 합니다. 계정 개인용 push protection과 저장소 자체 보호 설정은 구별해야 합니다. 지원되지 않는 형식이나 허용된 우회까지 모두 차단한다고 보장하지 않습니다.

## 비공개 저장소 분리 검토

실제 이전은 이번 패치에서 수행하지 않았습니다. 공개 Git 이력 삭제·저장소 접근 변경·서비스 재배포는 실행하지 않았습니다.

| 대상 | 권장 경계 | 이전 전 확인 |
|---|---|---|
| `worker/account/` | 계좌 전용 비공개 서버 | `src/account/analysis.ts`, 세션·TLS·저장·인증 의존 관계와 배포 자산의 전체 범위 |
| `desktop/lossguard/` | 비공개 데스크톱 손실감지 프로젝트 | Windows 실행·보안 저장·실제 체결 수량 대조 유지 |
| `scripts/build-account*.mjs`, `scripts/deploy-private-account.mjs` | 비공개 빌드·배포 경로 | 새 저장소가 공개 저장소 파일을 런타임에 임의로 가져오지 않도록 필요한 공통 코드를 버전 고정 |
| `.github/workflows/deploy-private-account.yml`, `inspect-private-account.yml` | 비공개 저장소 전용 배포 권한 | 기존 Secret을 코드/문서로 복사하지 않고 별도 저장소 또는 환경에 최소 권한으로 설정 |
| `src/account/workspace.tsx` 등 공개 진입 UI | 필요한 공개 상태·인증 진입만 남김 | 원시 계좌 내역·토큰·개인 식별정보가 공개 API·브라우저 번들에 포함되지 않는지 재검증 |

이전 순서는 의존 관계 고정 → 비공개 빌드·인증/경계 테스트 → 별도 배포 검증 → 공개 저장소에서 서버 구현 제거 → 공개 UI 계약 검증입니다. 계좌 도메인·인증·DB·소켓 공유 경계를 유지한 상태에서 이전해야 합니다.

서버 소스 파일만 옮겨도 과거 공개 Git 커밋에서 사라지지는 않습니다. 실제 키 유출이 확인되면 해당 키의 폐기·교체가 먼저이며, 이력 정리는 별도 범위로 수행해야 합니다. 비공개 저장소로 옮기는 것만으로 기존 유출 위험이 해소됐다고 판정하지 않습니다.
