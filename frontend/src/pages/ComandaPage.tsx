import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { api, extractError } from '@/lib/api';
import {
  formatBRL,
  formatClienteAutocompleteMeta,
  maskBRLInput,
  parseBRL,
  todayBR,
  isValidBRDate,
} from '@/lib/format';
import type { Cliente, ItemComanda, Peca } from '@/types';
import PageHeader from '@/components/PageHeader';
import Spinner from '@/components/Spinner';
import DateField from '@/components/DateField';
import TipoServicoRadios, { type TipoServico } from '@/components/TipoServicoRadios';
import AutocompleteSelect from '@/components/AutocompleteSelect';

const STORAGE_KEY = 'smartlimp:comanda';

const tipoLabel: Record<string, string> = {
  lavar: 'Lavar',
  passar: 'Passar',
  lavarpassar: 'Lavar e Passar',
  tingir: 'Tingir',
};

export default function ComandaPage() {
  const [loading, setLoading] = useState(true);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [pecas, setPecas] = useState<Peca[]>([]);

  const [idCliente, setIdCliente] = useState('');
  const [dataComanda, setDataComanda] = useState(todayBR());
  const [idPeca, setIdPeca] = useState('');
  const [quantidade, setQuantidade] = useState('');
  const [tipo, setTipo] = useState<TipoServico | ''>('');
  const [desconto, setDesconto] = useState('0,00');
  const [acrescimo, setAcrescimo] = useState('0,00');
  const [pagamento, setPagamento] = useState(false);
  const [pontosDisponiveis, setPontosDisponiveis] = useState(0);
  const [saldoCliente, setSaldoCliente] = useState(0);
  const [tipoCliente, setTipoCliente] = useState('');
  const [pontosUtilizados, setPontosUtilizados] = useState(0);
  const [itens, setItens] = useState<ItemComanda[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as ItemComanda[];
    } catch {
      return [];
    }
  });
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(itens));
  }, [itens]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [c, p] = await Promise.all([
          api.get<Cliente[]>('/clientes?status=ativo'),
          api.get<Peca[]>('/pecas'),
        ]);
        setClientes(c.data);
        setPecas(p.data);
      } catch (err) {
        toast.error(extractError(err, 'Erro ao carregar dados'));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    setPontosUtilizados(0);
    setPontosDisponiveis(0);
    setSaldoCliente(0);
    setTipoCliente('');
    if (!idCliente) return;
    (async () => {
      try {
        const [pts, sld, tip] = await Promise.all([
          api.get<{ quantidade: number }>(`/clientes/${idCliente}/pontos`),
          api.get<{ valor: number }>(`/clientes/${idCliente}/saldo`),
          api.get<{ tipo: string }>(`/clientes/${idCliente}/tipo`),
        ]);
        setPontosDisponiveis(Number(pts.data.quantidade));
        setSaldoCliente(Number(sld.data.valor));
        setTipoCliente(tip.data.tipo);
      } catch (err) {
        toast.error(extractError(err, 'Erro ao consultar cliente'));
      }
    })();
  }, [idCliente]);

  const adicionarItem = () => {
    if (!idCliente) return toast.error('Selecione um cliente');
    if (!idPeca) return toast.error('Selecione uma peça');
    if (!quantidade || Number(quantidade) < 1) return toast.error('Quantidade inválida');
    if (!tipo) return toast.error('Selecione o tipo de serviço');

    const peca = pecas.find((p) => p.id === Number(idPeca));
    if (!peca) return;
    const valor =
      tipo === 'lavar' ? peca.valor_lavar
      : tipo === 'passar' ? peca.valor_passar
      : tipo === 'lavarpassar' ? peca.valor_lavarpassar
      : peca.valor_tingir;

    const novo: ItemComanda = {
      id: Math.random().toString(36).slice(2, 11),
      id_peca: peca.id,
      id_cliente: Number(idCliente),
      descricao: peca.nome,
      quantidade_peca: Number(quantidade),
      valor_peca: valor,
      tipo,
    };
    setItens((it) => [...it, novo]);
    setQuantidade('');
    setIdPeca('');
  };

  const setItemQuantidade = (itemId: string, q: number) => {
    setItens((prev) =>
      prev.map((row) =>
        row.id === itemId ? { ...row, quantidade_peca: Math.max(1, q) } : row,
      ),
    );
  };

  const removerItem = (id: string) => setItens((it) => it.filter((i) => i.id !== id));

  const clienteOptions = useMemo(
    () =>
      clientes.map((c) => ({
        value: String(c.id),
        label: c.nome,
        meta: formatClienteAutocompleteMeta(c),
      })),
    [clientes],
  );

  const pecaOptions = useMemo(
    () => pecas.map((p) => ({ value: String(p.id), label: p.nome })),
    [pecas],
  );

  const totals = useMemo(() => {
    const subTotal = itens.reduce((acc, i) => acc + i.valor_peca * i.quantidade_peca, 0);
    const totalPecas = itens.reduce((acc, i) => acc + i.quantidade_peca, 0);
    const desc = parseBRL(desconto);
    const acr = parseBRL(acrescimo);
    let valorPontos = 0;
    if (pontosUtilizados === 250) valorPontos = 10;
    else if (pontosUtilizados === 350) valorPontos = 15;
    else if (pontosUtilizados === 440) valorPontos = 20;
    else if (pontosUtilizados === 540) valorPontos = 25;
    const subFinal = subTotal - desc + acr - valorPontos;
    const pontos = tipoCliente === 'fixo' ? Math.floor(subFinal / 3) : Math.floor(subFinal);
    const total = subFinal - saldoCliente;
    return { subTotal, totalPecas, valorPontos, pontosAcumulados: Math.max(0, pontos), total };
  }, [itens, desconto, acrescimo, pontosUtilizados, tipoCliente, saldoCliente]);

  const finalizar = async () => {
    if (submittingRef.current) return;
    if (!idCliente) return toast.error('Selecione um cliente');
    if (!isValidBRDate(dataComanda)) return toast.error('Data inválida');
    if (itens.length === 0) return toast.error('Adicione ao menos uma peça');

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { data } = await api.post<{ id: number; numero: number }>('/comandas', {
        id_cliente: Number(idCliente),
        data_comanda: dataComanda,
        pecas_comanda: itens.map((i) => ({
          id_peca: i.id_peca,
          id_cliente: i.id_cliente,
          descricao: i.descricao,
          quantidade_peca: i.quantidade_peca,
          valor_peca: i.valor_peca,
          tipo: i.tipo,
        })),
        desconto: parseBRL(desconto),
        acrescimo: parseBRL(acrescimo),
        pontos_acumulados: totals.pontosAcumulados,
        pontos_utilizados: pontosUtilizados,
        comanda_pagamento: pagamento ? 'S' : 'N',
      });
      toast.success(`Comanda #${data.numero} cadastrada!`);
      setItens([]);
      window.open(`/comandas/${data.id}/imprimir`, '_blank');
      setPagamento(false);
      setDesconto('0,00');
      setAcrescimo('0,00');
    } catch (err) {
      toast.error(extractError(err, 'Erro ao salvar comanda'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <Spinner label="Carregando dados da comanda…" />
      </div>
    );
  }

  return (
    <>
      <PageHeader dense title="Comanda" subtitle="Crie uma nova comanda para o cliente" />

      <section className="card mb-4 !p-4 sm:!p-5">
        <h2 className="card-title !mb-2">Dados da comanda</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="comanda-cliente">Cliente*</label>
            <AutocompleteSelect
              id="comanda-cliente"
              options={clienteOptions}
              value={idCliente}
              onChange={setIdCliente}
              placeholder="Digite para buscar o cliente…"
            />
          </div>
          <DateField id="comanda-data" label="Data*" value={dataComanda} onChange={setDataComanda} required />
          <div>
            <label htmlFor="comanda-peca">Peça</label>
            <AutocompleteSelect
              id="comanda-peca"
              options={pecaOptions}
              value={idPeca}
              onChange={setIdPeca}
              placeholder="Digite para buscar a peça…"
            />
          </div>
          <div>
            <label>Quantidade</label>
            <input
              type="number"
              min={1}
              className="input mt-1 py-2"
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
            />
          </div>
        </div>
        <div className="mt-2">
          <TipoServicoRadios
            compact
            name="comanda-tipo-servico"
            value={tipo}
            onChange={setTipo}
            legend="Tipo*"
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" className="btn-primary py-2" onClick={adicionarItem}>
            Adicionar peça
          </button>
          {idCliente && (
            <span className="text-xs text-slate-600 sm:text-sm">
              {tipoCliente && <span className="capitalize">Cliente {tipoCliente} • </span>}
              Pontos: <strong className="font-semibold text-slate-800">{pontosDisponiveis}</strong> • Saldo:{' '}
              <strong className="font-semibold text-slate-800">{formatBRL(saldoCliente)}</strong>
            </span>
          )}
        </div>
      </section>

      <section className="card mb-4 !p-4 sm:!p-5">
        <h2 className="card-title !mb-2">Itens</h2>
        {itens.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center text-sm leading-snug text-slate-600">
            Nenhuma peça ainda. Preencha os campos acima e clique em <span className="font-semibold">Adicionar peça</span>.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base text-sm">
              <thead>
                <tr>
                  <th className="w-20 py-2">Qtd</th>
                  <th className="py-2">Descrição</th>
                  <th className="py-2">Serviço</th>
                  <th className="py-2">Valor</th>
                  <th className="py-2">Sub-Total</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itens.map((i) => (
                  <tr key={i.id}>
                    <td className="py-2 align-middle">
                      <input
                        type="number"
                        min={1}
                        className="input w-full min-w-[4rem] py-1.5 text-sm"
                        value={i.quantidade_peca}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (!Number.isFinite(v)) return;
                          setItemQuantidade(i.id, v);
                        }}
                      />
                    </td>
                    <td className="py-2 font-medium text-slate-800">{i.descricao}</td>
                    <td className="py-2">{tipoLabel[i.tipo]}</td>
                    <td className="py-2 tabular-nums">{formatBRL(i.valor_peca)}</td>
                    <td className="py-2 tabular-nums text-slate-800">
                      {formatBRL(i.valor_peca * i.quantidade_peca)}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        className="btn-danger !rounded-lg !px-2.5 !py-1 !text-xs"
                        onClick={() => removerItem(i.id)}
                      >
                        Remover
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card mb-4 !p-4 sm:!p-5">
        <h2 className="card-title !mb-2">Desconto e acréscimo</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="text-emerald-700">Desconto</label>
            <input
              className="input mt-1 py-2"
              value={desconto}
              onChange={(e) => setDesconto(maskBRLInput(e.target.value))}
            />
          </div>
          <div>
            <label className="text-rose-700">Acréscimo</label>
            <input
              className="input mt-1 py-2"
              value={acrescimo}
              onChange={(e) => setAcrescimo(maskBRLInput(e.target.value))}
            />
          </div>
        </div>
      </section>

      <section className="card mb-4 !p-4 sm:!p-5">
        <h2 className="card-title !mb-2">Resumo</h2>
        <div className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
          <div className="stat-tile py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pontos a acumular</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{totals.pontosAcumulados}</p>
          </div>
          <div className="stat-tile py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Saldo cliente</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{formatBRL(saldoCliente)}</p>
          </div>
          <div className="stat-tile py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total de peças</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{totals.totalPecas}</p>
          </div>
          <div className="stat-tile border-brand-200/60 bg-gradient-to-br from-brand-50/80 to-surface py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-800/80">Valor total</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-brand-700">{formatBRL(totals.total)}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500/30"
              checked={pagamento}
              onChange={(e) => setPagamento(e.target.checked)}
            />
            Comanda de pagamento?
          </label>
          <button type="button" className="btn-primary min-w-[10rem]" disabled={submitting} onClick={finalizar}>
            {submitting ? 'Finalizando...' : 'Finalizar Comanda'}
          </button>
        </div>
      </section>
    </>
  );
}
