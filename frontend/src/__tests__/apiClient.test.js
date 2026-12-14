const mockInstance = {};

jest.mock('axios', () => ({ create: jest.fn(() => mockInstance) }));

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
});
