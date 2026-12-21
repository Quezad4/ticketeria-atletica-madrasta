import { describe, expect, it } from 'vitest'

import { type DiretoriaDoc, groupBySetor, latestGestao, SETORES, toDiretoriaView } from './diretoria'

// Nomes fictícios: a diretoria real é cadastrada pelo /admin.
let nextId = 1
function membro(data: Partial<DiretoriaDoc>): DiretoriaDoc {
  return { id: nextId++, nome: 'Pessoa', setor: 'presidencia', gestao: 2026, ...data }
}

describe('latestGestao', () => {
  it('escolhe o maior ano, em qualquer ordem', () => {
    expect(latestGestao([membro({ gestao: 2025 }), membro({ gestao: 2027 }), membro({ gestao: 2026 })])).toBe(2027)
  })

  it('sem membros, não há gestão', () => {
    expect(latestGestao([])).toBeNull()
  })

  it('ignora ano ausente ou quebrado', () => {
    expect(latestGestao([membro({ gestao: null }), membro({ gestao: 2030.5 }), membro({ gestao: 2024 })])).toBe(2024)
    expect(latestGestao([membro({ gestao: null })])).toBeNull()
  })
})

describe('groupBySetor', () => {
  it('segue a ordem dos setores da issue, não a ordem de cadastro', () => {
    const docs = [
      membro({ setor: 'patrocinio' }),
      membro({ setor: 'esportivo' }),
      membro({ setor: 'presidencia' }),
      membro({ setor: 'secretaria-tesouraria' }),
    ]
    expect(groupBySetor(docs).map((g) => g.titulo)).toEqual([
      'Presidência',
      'Secretaria e Tesouraria',
      'Esportivo',
      'Patrocínio',
    ])
  })

  it('a lista de setores é a da issue, nesta ordem', () => {
    expect(SETORES.map((s) => s.label)).toEqual([
      'Presidência',
      'Secretaria e Tesouraria',
      'Esportivo',
      'Marketing',
      'Bazar',
      'Eventos',
      'Associação',
      'Patrocínio',
    ])
  })

  it('setor sem membros não aparece', () => {
    const grupos = groupBySetor([membro({ setor: 'bazar' })])
    expect(grupos).toHaveLength(1)
    expect(grupos[0].setor).toBe('bazar')
  })

  it('ordena pelo campo ordem dentro do setor; sem ordem vai para o fim e empate vai por nome', () => {
    const docs = [
      membro({ nome: 'Sem Ordem', ordem: null }),
      membro({ nome: 'Bruna', ordem: 2 }),
      membro({ nome: 'Ana', ordem: 2 }),
      membro({ nome: 'Carlos', ordem: 1 }),
      membro({ nome: 'Zeca', ordem: 0 }),
    ]
    expect(groupBySetor(docs)[0].membros.map((m) => m.nome)).toEqual(['Zeca', 'Carlos', 'Ana', 'Bruna', 'Sem Ordem'])
  })

  it('ignora membro sem nome ou com setor desconhecido', () => {
    const grupos = groupBySetor([membro({ nome: '   ' }), membro({ setor: 'outro' }), membro({ nome: 'Válido' })])
    expect(grupos.flatMap((g) => g.membros.map((m) => m.nome))).toEqual(['Válido'])
  })

  it('cargo vazio vira null e o texto é aparado', () => {
    const [grupo] = groupBySetor([membro({ nome: '  Ana  ', cargo: '  ' }), membro({ nome: 'Bia', cargo: ' Presidente ' })])
    expect(grupo.membros.map(({ nome, cargo }) => ({ nome, cargo }))).toEqual([
      { nome: 'Ana', cargo: null },
      { nome: 'Bia', cargo: 'Presidente' },
    ])
  })

  it('usa a foto populada; sem foto ou só com o id, usa a imagem padrão (null)', () => {
    const docs = [
      membro({ nome: 'Com Foto', ordem: 1, foto: { url: '/api/media/file/a.png', alt: 'Ana sorrindo', width: 300, height: 300 } }),
      membro({ nome: 'Sem Alt', ordem: 2, foto: { url: '/api/media/file/b.png', alt: '' } }),
      membro({ nome: 'Só Id', ordem: 3, foto: 7 }),
      membro({ nome: 'Sem Foto', ordem: 4, foto: null }),
    ]
    expect(groupBySetor(docs)[0].membros.map((m) => m.foto)).toEqual([
      { url: '/api/media/file/a.png', alt: 'Ana sorrindo', width: 300, height: 300 },
      { url: '/api/media/file/b.png', alt: 'Foto de Sem Alt', width: null, height: null },
      null,
      null,
    ])
  })
})

describe('toDiretoriaView', () => {
  it('mostra só a gestão mais recente, com o ano', () => {
    const view = toDiretoriaView([
      membro({ nome: 'Antiga', gestao: 2025 }),
      membro({ nome: 'Atual', gestao: 2026 }),
      membro({ nome: 'Atual Marketing', gestao: 2026, setor: 'marketing' }),
    ])
    expect(view?.ano).toBe(2026)
    expect(view?.setores.flatMap((g) => g.membros.map((m) => m.nome))).toEqual(['Atual', 'Atual Marketing'])
  })

  it('sem nenhum membro, devolve null (a página mostra o aviso)', () => {
    expect(toDiretoriaView([])).toBeNull()
  })
})
