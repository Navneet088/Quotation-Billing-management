import { useQuery } from '@tanstack/react-query';
import { http } from '@/services/api';
import type { DashboardData } from '@/types';

export const useDashboard = () =>
  useQuery({ queryKey: ['dashboard'], queryFn: () => http.get<DashboardData>('/dashboard'), refetchInterval: 60_000 });
