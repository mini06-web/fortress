/* 관리자 설정 — 게임 화면의 [선생님 메뉴 → 처음 설정]에서 자동으로 만들어집니다. 직접 고치지 마세요.
 * GitHub 토큰은 관리자 비밀번호로 암호화(AES-GCM, PBKDF2)되어 있어 비밀번호 없이는 쓸 수 없습니다. */
window.ADMIN_CONFIG = {
  "owner": "mini06-web",
  "repo": "fortress",
  "dir": "typing-game",
  "branch": "main",
  "secret": {
    "salt": "wxBI+HbVoeuA269Hge+ZVQ==",
    "iv": "4EbeIQNC3Q9afLGB",
    "iter": 310000,
    "data": "yGmvKArdW78Rjm2v6Pg36Ir4RJBxTLzu1m2F+XE26vixMefoOn4NuY4fI6CJXWU30k9C48MbvyrZbFrWNt0KY7x+/tSzoZg2SwAcru6MKUDN/F9JlVPsKZtblQw+5DvZmsmFrIUpwKEVDA2E4Q=="
  }
};
