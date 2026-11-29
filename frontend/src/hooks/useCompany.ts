import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http } from '@/services/api';
import type { Company } from '@/types';
import type { CompanyFormValues } from '@/validations/company';

const KEY = ['company'];

export const useCompany = () => useQuery({ queryKey: KEY, queryFn: () => http.get<Company | null>('/company') });

export function useSaveCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: CompanyFormValues) => http.put<Company>('/company', v),
    onSuccess: (c) => qc.setQueryData(KEY, c),
  });
}

export function useUploadCompanyImage(kind: 'logo' | 'signature') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => http.upload<Company>(`/company/image/${kind}`, file),
    onSuccess: (c) => qc.setQueryData(KEY, c),
  });
}

export function useRemoveCompanyImage(kind: 'logo' | 'signature') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => http.del<Company>(`/company/image/${kind}`),
    onSuccess: (c) => qc.setQueryData(KEY, c),
  });
}
