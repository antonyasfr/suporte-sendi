-- Atualização 001: permite que cada suporte apague os anexos que ELE enviou nas conversas
-- (a extensão apaga sozinha os que passaram de 24 horas).
-- Rodar uma vez no SQL Editor.
create policy "conversas apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'conversas' and (storage.foldername(name))[1] = auth.uid()::text);
