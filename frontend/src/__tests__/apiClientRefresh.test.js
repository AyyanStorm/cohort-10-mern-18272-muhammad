import { apiClient } from '../api/client.js';

jest.mock('react-hot-toast', () => ({ error: jest.fn() }));

function makeResponse(config, status, data = {}) {
  return { data, status, statusText: 'OK', headers: {}, config };
}

function unauthorized(config) {
  const error = new Error('Request failed with status code 401');
  error.config = config;
  error.response = makeResponse(config, 401, { success: false });
  return error;
}

describe('apiClient refresh interceptor', () => {
  const originalAdapter = apiClient.defaults.adapter;
  let refreshCalls;

  beforeEach(() => {
    refreshCalls = 0;
  });

  afterAll(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it('refreshes once and retries the original request after a 401', async () => {
    apiClient.defaults.adapter = jest.fn(async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1;
        return makeResponse(config, 200, { success: true, data: { token: 'fresh' } });
      }
      if (!config._retry) throw unauthorized(config);
      return makeResponse(config, 200, { success: true, data: { ok: true } });
    });

    const response = await apiClient.get('/users/me');

    expect(response.data.data).toEqual({ ok: true });
    expect(refreshCalls).toBe(1);
  });

  it('shares one refresh across concurrent 401 responses', async () => {
    let releaseRefresh;
    const refreshGate = new Promise((resolve) => {
      releaseRefresh = resolve;
    });

    apiClient.defaults.adapter = jest.fn(async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1;
        await refreshGate;
        return makeResponse(config, 200, { success: true, data: { token: 'fresh' } });
      }
      if (!config._retry) throw unauthorized(config);
      return makeResponse(config, 200, { success: true, data: { url: config.url } });
    });

    const first = apiClient.get('/notes');
    const second = apiClient.get('/users/me');
    releaseRefresh();

    const [one, two] = await Promise.all([first, second]);
    expect(refreshCalls).toBe(1);
    expect(one.data.data.url).toBe('/notes');
    expect(two.data.data.url).toBe('/users/me');
  });

  it('does not try to refresh for an exempt auth endpoint', async () => {
    apiClient.defaults.adapter = jest.fn(async (config) => {
      if (config.url === '/auth/refresh') refreshCalls += 1;
      throw unauthorized(config);
    });

    await expect(apiClient.post('/auth/login', {})).rejects.toThrow('401');
    expect(refreshCalls).toBe(0);
  });

  it('rejects when the refresh request itself fails', async () => {
    apiClient.defaults.adapter = jest.fn(async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1;
        throw unauthorized(config);
      }
      throw unauthorized(config);
    });

    await expect(apiClient.get('/users/me')).rejects.toThrow('401');
    expect(refreshCalls).toBe(1);
  });
});
