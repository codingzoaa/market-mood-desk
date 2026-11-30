# Linux 서버에서 마켓노트 토스 감시 실행

Python 3.11 이상과 systemd가 있는 서버에서 실행합니다. 토스증권 WTS에
서버의 실제 공인 송신 IPv4를 등록하세요. 같은 토스 Client ID를 사용하는
Windows 프로그램은 Linux 서비스를 시작하기 전에 종료합니다.

저장소의 이 폴더에서 실행합니다.

```sh
sudo install -d -m 0755 /opt/marketnote-toss /etc/marketnote-toss
sudo install -m 0644 paper-monitor.py /opt/marketnote-toss/
sudo python3 -m venv /opt/marketnote-toss/venv
sudo /opt/marketnote-toss/venv/bin/pip install 'websockets>=15,<17'
sudo install -m 0644 paper-rules.example.json /etc/marketnote-toss/rules.json
sudo install -m 0644 marketnote-toss.service /etc/systemd/system/
```

`rules.json`을 본인 종목 기준으로 수정하세요. 다음 파일은 root 소유,
권한 0600으로 만들고 콘솔에서 직접 편집해 파일마다 해당 값만 한 줄 저장합니다.

- `/etc/marketnote-toss/toss-client-id`
- `/etc/marketnote-toss/toss-client-secret`
- `/etc/marketnote-toss/marketnote-upload-key`

계좌가 여러 개면 `/etc/marketnote-toss/settings`에 `TOSS_ACCOUNT_SEQ=계좌순번`을
적습니다. 기존 모의 체결 중복 방지 기록을 유지하려면 Windows 프로그램을
종료한 상태에서 기존 SQLite 파일을 서버 서비스의 상태 디렉터리로 이전합니다.

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now marketnote-toss
sudo journalctl -u marketnote-toss -n 30
```

`Marketnote synced`가 뜬 뒤 마켓노트 계좌분석에서 갱신 시각을 확인합니다.
중지 명령은 `sudo systemctl disable --now marketnote-toss`입니다.
