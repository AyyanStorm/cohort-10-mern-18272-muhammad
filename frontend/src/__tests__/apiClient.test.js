const mockInstance = {
  interceptors: {
    request: { use: jest.fn() },
    response: { use: jest.fn() },
  },
};

jest.mock('axios', () => ({ create: jest.fn(() => mockInstance) }));

describe('apiClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetModules();
    window.localStorage.clear();
  });

  it('adds the bearer token to outgoing requests', async () => {
    window.localStorage.setItem('notes.token', 'abc123');
    await import('../api/client.js');

    const requestHandler = mockInstance.interceptors.request.use.mock.calls[0][0];
    const config = requestHandler({ headers: {} });
    expect(config.headers.Authorization).toBe('Bearer abc123');
  });

  it('leaves requests alone without a token', async () => {
    await import('../api/client.js');

    const requestHandler = mockInstance.interceptors.request.use.mock.calls[0][0];
    const config = requestHandler({ headers: {} });
    expect(config.headers.Authorization).toBeUndefined();
  });

  it('clears the token and redirects on 401 responses', async () => {
    window.localStorage.setItem('notes.token', 'abc123');
    await import('../api/client.js');

    const responseError = mockInstance.interceptors.response.use.mock.calls[0][1];
    await expect(responseError({ response: { status: 401 } })).rejects.toBeTruthy();
    expect(window.localStorage.getItem('notes.token')).toBeNull();
  });

  it('passes other errors through untouched', async () => {
    await import('../api/client.js');

    const responseError = mockInstance.interceptors.response.use.mock.calls[0][1];
    const error = { response: { status: 500 } };
    await expect(responseError(error)).rejects.toBe(error);
  });

  it('keeps a successful response intact', async () => {
    await import('../api/client.js');

    const successHandler = mockInstance.interceptors.response.use.mock.calls[0][0];
    const response = { data: { ok: true } };
    expect(successHandler(response)).toBe(response);
  });
});
