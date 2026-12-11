import { render, screen } from '@testing-library/react';

import { io } from 'socket.io-client';
import { SocketProvider, useSocket } from '../context/SocketContext.jsx';

jest.mock('socket.io-client', () => ({ io: jest.fn() }));
jest.mock('../context/AuthContext.jsx', () => ({ useAuth: () => ({ user: { id: 1 } }) }));

function Probe() {
  const { socket } = useSocket();
  return <p>{socket ? 'connected' : 'idle'}</p>;
}

describe('SocketContext', () => {
  const fakeSocket = { disconnect: jest.fn(), on: jest.fn(), off: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    io.mockReturnValue(fakeSocket);
  });

  it('returns a null socket outside a provider', () => {
    render(<Probe />);
    expect(screen.getByText('idle')).toBeInTheDocument();
  });

  it('connects with the stored token and disconnects on unmount', () => {
    window.localStorage.setItem('notes.token', 'token-123');

    const { unmount } = render(
      <SocketProvider>
        <Probe />
      </SocketProvider>,
    );

    expect(io).toHaveBeenCalledWith('http://localhost:5000', {
      auth: { token: 'token-123' },
      transports: ['websocket', 'polling'],
    });
    expect(screen.getByText('connected')).toBeInTheDocument();

    unmount();
    expect(fakeSocket.disconnect).toHaveBeenCalled();
  });

  it('does not connect without a token', () => {
    render(
      <SocketProvider>
        <Probe />
      </SocketProvider>,
    );

    expect(io).not.toHaveBeenCalled();
    expect(screen.getByText('idle')).toBeInTheDocument();
  });
});
