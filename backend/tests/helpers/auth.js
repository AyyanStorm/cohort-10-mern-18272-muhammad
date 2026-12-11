import request from 'supertest';

export async function createUserAndToken(app, overrides = {}) {
  const user = {
    name: 'Test User',
    email: `user-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`,
    password: 'password123',
    ...overrides,
  };

  const signupResponse = await request(app).post('/api/auth/signup').send(user);
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: user.email, password: user.password });

  return {
    credentials: user,
    user: signupResponse.body.data.user,
    token: loginResponse.body.data.token,
  };
}

export function authHeader(token) {
  return { Authorization: `Bearer ${token}` };
}
