// k6 workload for the category stampede experiment (synthetic example).
// Every virtual user sends one request; all start together against an empty cache.
//   k6 run --summary-export=summary.json -e VUS=100 stampede.js
import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.BASE_URL || 'http://localhost:8080';
const VUS = Number(__ENV.VUS || 100);

export const options = {
  scenarios: {
    cache_stampede: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: 1,
      maxDuration: '30s',
    },
  },
};

export default function () {
  const res = http.get(`${BASE}/v1/categories`);
  check(res, {
    'status is 200': (r) => r.status === 200,
    'all 25 categories returned': (r) => r.json('categories').length === 25,
  });
}
