import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 10,
  duration: '15s',
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<500'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:8080';

export default function () {
  const loginRes = http.post(
    `${BASE}/api/auth/login`,
    JSON.stringify({ email: 'alice@securebank.local', password: 'CustomerPass123!' }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  check(loginRes, { 'login 200': (r) => r.status === 200 });

  const token = loginRes.json('token');
  if (token) {
    const accRes = http.get(`${BASE}/api/accounts`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    check(accRes, { 'accounts 200': (r) => r.status === 200 });
  }
  sleep(0.5);
}
