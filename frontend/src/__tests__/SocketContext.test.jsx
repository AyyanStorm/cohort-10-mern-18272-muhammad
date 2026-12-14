import { render, screen } from '@testing-library/react';

import { io } from 'socket.io-client';
import { SocketProvider, useSocket } from '../context/SocketContext.jsx';

jest.mock('socket.io-client', () => ({ io: jest.fn() }));

let mockUser = { id: 1 };
jest.mock('../context/AuthContext.jsx', () => ({ useAuth: () => ({ user: mockUser }) }));

function Probe() {
  const { socket } = useSocket();
  return <p>{socket ? 'connected' : 'idle'}</p>;
}

describe('SocketContext', () => {
  const fakeSocket = { disconnect: jest.fn(), on: jest.fn(), off: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = { id: 1 };
    io.mockReturnValue(fakeSocket);
  });

  it('returns a null socket outside a provider', () => {
    render(<Probe />);
    expect(screen.getByText('idle')).toBeInTheDocument();
  });

  it('connects with the session cookie and disconnects on unmount', () => {
    const { unmount } = render(
      <SocketProvider>
        <Probe />
      </SocketProvider>,
    );

    // The cookie is sent by the browser, so the handshake carries no token; the
    // path must match the cookie's /api scope.
    expect(io).toHaveBeenCalledWith('http://localhost:5000', {
      path: '/api/socket.io',
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });
    expect(screen.getByText('connected')).toBeInTheDocument();

    unmount();
    expect(fakeSocket.disconnect).toHaveBeenCalled();
  });

  it('does not connect without a signed-in user', () => {
    mockUser = null;

    render(
      <SocketProvider>
        <Probe />
      </SocketProvider>,
    );

    expect(io).not.toHaveBeenCalled();
    expect(screen.getByText('idle')).toBeInTheDocument();
  });
});
