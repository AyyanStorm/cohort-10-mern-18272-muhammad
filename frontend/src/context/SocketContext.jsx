import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';

import { SOCKET_URL } from '../config/env.js';
import { getToken } from '../utils/storage.js';
import { useAuth } from './AuthContext.jsx';

export const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState(null);

  useEffect(() => {
    const token = getToken();
    if (!user || !token) return undefined;

    const instance = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });
    // Connecting to a socket is exactly the external-system sync effects are for;
    // the state update exposes the live connection to consumers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSocket(instance);

    return () => {
      instance.disconnect();
    };
  }, [user]);

  const value = useMemo(() => ({ socket }), [socket]);
  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  const context = useContext(SocketContext);
  return context ?? { socket: null };
}

export default SocketContext;
