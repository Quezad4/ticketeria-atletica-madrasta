import { describe, expect, it } from 'vitest'

import { type ModalidadeDoc, toModalidades } from './modalidades'

let nextId = 1
function modalidade(data: Partial<ModalidadeDoc>): ModalidadeDoc {
  return { id: nextId++, nome: 'Modalidade', ...data }
}

describe('toModalidades', () => {
  it('ordena pelo campo ordem; sem ordem vai para o fim e empate vai por nome', () => {
    const docs = [
      modalidade({ nome: 'Xadrez', ordem: null }),
      modalidade({ nome: 'Vôlei', ordem: 2 }),
      modalidade({ nome: 'Basquete', ordem: 2 }),
      modalidade({ nome: 'Futsal', ordem: 1 }),
      modalidade({ nome: 'Atletismo', ordem: 0 }),
      modalidade({ nome: 'Natação' }),
    ]
    expect(toModalidades(docs).map((m) => m.nome)).toEqual([
      'Atletismo',
      'Futsal',
      'Basquete',
      'Vôlei',
      'Natação',
      'Xadrez',
    ])
  })

  it('sem modalidades, lista vazia (a página mostra o aviso)', () => {
    expect(toModalidades([])).toEqual([])
  })

  it('ignora modalidade sem nome', () => {
    expect(toModalidades([modalidade({ nome: '  ' }), modalidade({ nome: null }), modalidade({ nome: 'Judô' })]).map((m) => m.nome)).toEqual(['Judô'])
  })

  it('apara os textos; descrição vazia vira null', () => {
    const [a, b] = toModalidades([
      modalidade({ nome: '  Futsal ', descricao: '  ', ordem: 1 }),
      modalidade({ nome: 'Vôlei', descricao: ' Treinos às terças. ', ordem: 2 }),
    ])
    expect([a.nome, a.descricao]).toEqual(['Futsal', null])
    expect([b.nome, b.descricao]).toEqual(['Vôlei', 'Treinos às terças.'])
  })

  it('usa a imagem populada; sem imagem ou só com o id, usa a imagem padrão (null)', () => {
    const docs = [
      modalidade({ nome: 'Com Imagem', ordem: 1, imagem: { url: '/api/media/file/a.png', alt: 'Time de futsal', width: 800, height: 600 } }),
      modalidade({ nome: 'Sem Alt', ordem: 2, imagem: { url: '/api/media/file/b.png', alt: '' } }),
      modalidade({ nome: 'Só Id', ordem: 3, imagem: 7 }),
      modalidade({ nome: 'Sem Url', ordem: 4, imagem: { url: null, alt: 'x' } }),
      modalidade({ nome: 'Sem Imagem', ordem: 5, imagem: null }),
    ]
    expect(toModalidades(docs).map((m) => m.imagem)).toEqual([
      { url: '/api/media/file/a.png', alt: 'Time de futsal', width: 800, height: 600 },
      { url: '/api/media/file/b.png', alt: 'Sem Alt', width: null, height: null },
      null,
      null,
      null,
    ])
  })
})
