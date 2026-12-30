import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../lib/axios';
import { getTheme, setTheme } from '../lib/theme';
import type { Theme } from '../lib/theme';

/** Light, dark or like the system: saved with the account, so it follows the user to other devices */
export function useTheme(userId?: string) {
  const [theme, setCurrent] = useState(getTheme);
  const queryClient = useQueryClient();
  const queryKey = ['userPreferences', userId]; // Shared with the account settings page
  const url = `/users/${userId}/preferences`;

  const { data } = useQuery<{ preferences: { theme?: Theme } | null }>({
    queryKey,
    queryFn: async () => (await api.get(url)).data,
    enabled: !!userId,
  });
  const saved = data?.preferences?.theme;

  useEffect(() => {
    if (!saved) return;
    setTheme(saved);
    setCurrent(saved);
  }, [saved]);

  const saveMutation = useMutation({
    // The server replaces all preferences at once: read them first, or the others are lost
    mutationFn: async (next: Theme) => {
      const { preferences } = (await api.get(url)).data;
      return (await api.put(url, { preferences: { ...preferences, theme: next } })).data;
    },
    onSuccess: (result) => queryClient.setQueryData(queryKey, result),
    onError: () => toast.error('Chưa lưu được giao diện vào tài khoản, chỉ đổi trên máy này'),
  });

  return {
    theme,
    changeTheme: (next: Theme) => {
      setTheme(next);
      setCurrent(next);
      saveMutation.mutate(next);
    },
  };
}
