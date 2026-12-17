import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth.store';

export interface OnlineUser {
  id: string;
  email: string;
  fullName: string;
}

const WS_URL = import.meta.env.VITE_WS_URL || window.location.origin;

export function useProjectSocket(projectId?: string | null) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const queryClient = useQueryClient();
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);

  useEffect(() => {
    if (!accessToken) return;

    const socket: Socket = io(WS_URL, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      if (projectId) {
        socket.emit('join:project', { projectId }, (ack?: { onlineUsers?: OnlineUser[] }) => {
          if (ack?.onlineUsers) {
            setOnlineUsers(ack.onlineUsers);
          }
        });
      }
    });

    socket.on('presence:update', (payload: { projectId: string; onlineUsers: OnlineUser[] }) => {
      if (payload.projectId === projectId) {
        setOnlineUsers(payload.onlineUsers);
      }
    });

    socket.on('task:created', () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['project-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['org-dashboard'] });
    });

    socket.on('task:updated', () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['task'] });
      queryClient.invalidateQueries({ queryKey: ['project-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['dependencies'] });
    });

    socket.on('task:deleted', () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['project-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['dependencies'] });
    });

    socket.on('dependency:updated', () => {
      queryClient.invalidateQueries({ queryKey: ['dependencies'] });
      queryClient.invalidateQueries({ queryKey: ['task'] });
    });

    socket.on('comment:created', (payload: { taskId: string }) => {
      queryClient.invalidateQueries({ queryKey: ['comments', payload.taskId] });
      queryClient.invalidateQueries({ queryKey: ['task', payload.taskId] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    });

    socket.on('notification:new', () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });

    return () => {
      if (projectId) {
        socket.emit('leave:project', { projectId });
      }
      socket.disconnect();
    };
  }, [accessToken, projectId, queryClient]);

  return { onlineUsers };
}
