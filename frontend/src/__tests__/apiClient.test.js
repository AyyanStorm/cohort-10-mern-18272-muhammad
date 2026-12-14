const mockInstance = {
  interceptors: {
    response: { use: jest.fn() },
  },
};

jest.mock('axios', () => ({ create: jest.fn(() => mockInstance) }));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { error: jest.fn(), success: jest.fn() },
}));

describe('apiClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetModules();
  });

  it('sends the auth cookie with every request', async () => {
    await import('../api/client.js');

    const { create } = jest.requireMock('axios');
    const config = create.mock.calls[0][0];
    expect(config.withCredentials).toBe(true);
    expect(config.headers).not.toHaveProperty('Authorization');
  });

  it('never reads or writes a token in browser storage', async () => {
    window.localStorage.setItem('notes.token', 'stale');
    await import('../api/client.js');

    expect(window.localStorage.getItem('notes.token')).toBe('stale');
    const { create } = jest.requireMock('axios');
    expect(JSON.stringify(create.mock.calls)).not.toContain('Bearer');
  });

  it('registers a response interceptor that toasts once on 429', async () => {
    await import('../api/client.js');

    expect(mockInstance.interceptors.response.use).toHaveBeenCalledTimes(1);
    const [onFulfilled, onRejected] = mockInstance.interceptors.response.use.mock.calls[0];
    const toast = jest.requireMock('react-hot-toast').default;

    const error = { response: { status: 429 } };
    await expect(onRejected(error)).rejects.toBe(error);
    expect(toast.error).toHaveBeenCalledWith('Slow down a little, try again in a moment', {
      id: 'rate-limited',
    });

    // The rejection still reaches the caller: the client never retries or hides it.
    expect(onFulfilled({ status: 200 })).toEqual({ status: 200 });
  });

  it('does not toast for other failures', async () => {
    await import('../api/client.js');
    const [, onRejected] = mockInstance.interceptors.response.use.mock.calls[0];
    const toast = jest.requireMock('react-hot-toast').default;

    const error = { response: { status: 500 } };
    await expect(onRejected(error)).rejects.toBe(error);
    expect(toast.error).not.toHaveBeenCalled();
  });
});
