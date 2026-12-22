-- Cores dos ministérios mais distintas entre si, nos temas claro e escuro.
-- Calculadas para afastar ao máximo cada par (e da Igreja e da Ceia, que também aparecem como pontos),
-- com contraste de pelo menos 3:1 sobre o fundo claro e o escuro. A Igreja (geral) usa o azul do tema.
select set_config('app.skip_audit', 'on', true);
update public.ministries m set color = v.color
  from (values
  ('Social Kairós', '#e21649'),
  ('Sonoplastia', '#d77b07'),
  ('Ministério Infantil', '#849b33'),
  ('Koinonia', '#207c26'),
  ('Mídia', '#289b9e'),
  ('Eleve (Jovens)', '#0073c2'),
  ('Intercessão', '#728cf8'),
  ('Louvor', '#8c3de8'),
  ('Eventos', '#ab2299'),
  ('Mulheres', '#f600cf'),
  ('Obreiros', '#5e646a')
  ) as v(name, color)
 where m.name = v.name;
select set_config('app.skip_audit', 'off', true);
select public.log_action('ajustou as cores dos ministérios', 'ministério', null, 'Cores mais distintas entre si nos temas claro e escuro');
