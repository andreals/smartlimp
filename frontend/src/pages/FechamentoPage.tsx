import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { api, extractError } from '@/lib/api';
import { formatBRL, formatClienteAutocompleteMeta } from '@/lib/format';
import type { FechamentoOut } from '@/types';
import PageHeader from '@/components/PageHeader';
import Spinner from '@/components/Spinner';
import EmptyState from '@/components/EmptyState';
import AutocompleteSelect from '@/components/AutocompleteSelect';
import Modal from '@/components/Modal';

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const ANOS = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - 2 + i);

type TipoFiltro = '' | 'fixo' | 'avulso';

interface ClienteFechamento {
  id: number;
  nome: string;
  celular: string;
  telefone: string;
  bairro: string;
}

export default function FechamentoPage() {
  const hoje = new Date();
  const [mes, setMes] = useState(String(hoje.getMonth() + 1));
  const [ano, setAno] = useState(String(hoje.getFullYear()));
  const [tipoFiltro, setTipoFiltro] = useState<TipoFiltro>('');
  const [clientes, setClientes] = useState<ClienteFechamento[]>([]);
  const [loadingClientes, setLoadingClientes] = useState(false);
  const [idCliente, setIdCliente] = useState('');
  const [resultado, setResultado] = useState<FechamentoOut | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingFechar, setLoadingFechar] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [valorPago, setValorPago] = useState('');
  const [editando, setEditando] = useState(false);
  const [taxaEntrega, setTaxaEntrega] = useState('0,00');

  const fmtDecimal = (n: number) => n.toFixed(2).replace('.', ',');

  const aplicarResultado = (data: FechamentoOut) => {
    setResultado(data);
    setTaxaEntrega(fmtDecimal(data.taxa_entrega ?? 0));
  };

  useEffect(() => {
    setIdCliente('');
    setResultado(null);
    setLoadingClientes(true);
    api
      .get<ClienteFechamento[]>('/financeiro/clientes-fechamento', {
        params: { mes, ano, tipo_cliente: tipoFiltro },
      })
      .then(({ data }) => setClientes(data))
      .catch((err) => toast.error(extractError(err, 'Erro ao carregar clientes')))
      .finally(() => setLoadingClientes(false));
  }, [mes, ano, tipoFiltro]);

  const filtrar = async () => {
    if (!idCliente) {
      toast.error('Selecione um cliente');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.get<FechamentoOut>('/financeiro/fechamento', {
        params: { id_cliente: idCliente, mes, ano },
      });
      aplicarResultado(data);
    } catch (err) {
      toast.error(extractError(err, 'Erro ao buscar fechamento'));
    } finally {
      setLoading(false);
    }
  };

  const parseValorPago = (s: string) => {
    const n = parseFloat(s.replace(/\./g, '').replace(',', '.'));
    return isNaN(n) ? 0 : n;
  };

  const realizarFechamento = () => {
    if (!idCliente || !resultado) return;
    setEditando(false);
    setValorPago(fmtDecimal(totalComTaxa));
    setModalOpen(true);
  };

  const editarFechamento = () => {
    if (!resultado?.valor_pago) return;
    setEditando(true);
    setValorPago(fmtDecimal(resultado.valor_pago));
    setModalOpen(true);
  };

  const confirmarFechamento = async () => {
    const valor = parseValorPago(valorPago);
    if (valor <= 0) {
      toast.error('Informe um valor válido');
      return;
    }
    setModalOpen(false);
    setLoadingFechar(true);
    try {
      await api.post('/financeiro/fechamento', {
        id_cliente: Number(idCliente),
        mes: Number(mes),
        ano: Number(ano),
        valor_pago: valor,
        taxa_entrega: valorTaxa,
      });
      toast.success('Fechamento realizado com sucesso');
      const { data } = await api.get<FechamentoOut>('/financeiro/fechamento', {
        params: { id_cliente: idCliente, mes, ano },
      });
      aplicarResultado(data);
    } catch (err) {
      toast.error(extractError(err, 'Erro ao realizar fechamento'));
    } finally {
      setLoadingFechar(false);
    }
  };

  const clienteOptions = useMemo(
    () => [
      {
        value: '',
        label: clientes.length === 0 ? 'Nenhum cliente com comandas neste mês' : 'Selecione um cliente',
      },
      ...clientes.map((c) => ({
        value: String(c.id),
        label: c.nome,
        meta: formatClienteAutocompleteMeta(c),
      })),
    ],
    [clientes],
  );

  const fmtData = (iso: string) => iso.split('-').reverse().join('/');
  const isFixo = resultado?.tipo_cliente === 'fixo' && !!resultado?.pacote;
  const valorTaxa = parseValorPago(taxaEntrega);
  const totalComTaxa = (resultado?.total ?? 0) + valorTaxa;
  const pendente =
    !!resultado &&
    (resultado.comandas.some((c) => c.efetuou_pagamento === 'N') ||
      (resultado.antecipado && resultado.valor_pago == null && totalComTaxa > 0));
  const mesNome = MESES[Number(mes) - 1];

  return (
    <>
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editando ? 'Editar Valor Pago' : 'Realizar Fechamento'}
        subtitle={resultado ? `${resultado.cliente} — ${mesNome} ${ano}` : ''}
        size="md"
      >
        {resultado && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
              <span className="text-slate-600">
                Total do mês{valorTaxa > 0 ? ` (inclui taxa de entrega de ${formatBRL(valorTaxa)})` : ''}
              </span>
              <span className="font-semibold text-slate-900">{formatBRL(totalComTaxa)}</span>
            </div>

            <div>
              <label htmlFor="valor-pago" className="block text-sm font-medium text-slate-700">
                Valor pago (R$)
              </label>
              <input
                id="valor-pago"
                type="text"
                inputMode="decimal"
                className="input mt-1 w-full"
                value={valorPago}
                onChange={(e) => setValorPago(e.target.value)}
                autoFocus
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button type="button" className="btn-secondary" onClick={() => setModalOpen(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={confirmarFechamento}
                disabled={loadingFechar}
              >
                {loadingFechar ? 'Fechando…' : 'Confirmar'}
              </button>
            </div>
          </div>
        )}
      </Modal>
      <PageHeader title="Fechamento" subtitle="Fechamento mensal por cliente" />

      <section className="card mb-6">
        <div className="grid gap-3 md:grid-cols-6">
          <div>
            <label>Mês</label>
            <select className="input mt-1" value={mes} onChange={(e) => setMes(e.target.value)}>
              {MESES.map((m, i) => (
                <option key={i + 1} value={String(i + 1)}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label>Ano</label>
            <select className="input mt-1" value={ano} onChange={(e) => setAno(e.target.value)}>
              {ANOS.map((y) => (
                <option key={y} value={String(y)}>{y}</option>
              ))}
            </select>
          </div>
          <div>
            <label>Tipo</label>
            <select
              className="input mt-1"
              value={tipoFiltro}
              onChange={(e) => setTipoFiltro(e.target.value as TipoFiltro)}
            >
              <option value="">Todos</option>
              <option value="fixo">Mensalista</option>
              <option value="avulso">Avulso</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label>Cliente</label>
            <AutocompleteSelect
              options={clienteOptions}
              value={idCliente}
              onChange={setIdCliente}
              placeholder={loadingClientes ? 'Carregando…' : 'Digite para buscar…'}
            />
          </div>
        </div>
        <div className="mt-3 flex justify-end">
          <button className="btn-primary" onClick={filtrar} disabled={loading || loadingClientes}>
            Filtrar
          </button>
        </div>
      </section>

      {loading ? (
        <Spinner />
      ) : resultado ? (
        resultado.comandas.length === 0 ? (
          <EmptyState
            title="Sem comandas"
            description={`Nenhuma comanda em ${mesNome} de ${ano} para este cliente.`}
          />
        ) : (
          <>
            <section className="card mb-6">
              <h2 className="mb-3 text-base">{resultado.cliente}</h2>
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>#Comanda</th>
                      <th>Data</th>
                      <th>{isFixo ? 'Qtd Pacote' : 'Qtd Peças'}</th>
                      <th>{isFixo ? 'Valor Avulso' : 'Valor Total'}</th>
                      <th>Situação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {resultado.comandas.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <a
                            className="text-brand-600 hover:underline"
                            href={`/comandas/${c.id}/imprimir`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            #{c.numero}
                          </a>
                        </td>
                        <td>{c.data}</td>
                        <td>{c.quantidade}</td>
                        <td>{formatBRL(c.valor_avulso)}</td>
                        <td>
                          {c.efetuou_pagamento === 'S' ? (
                            <span className="pill-success">Pago</span>
                          ) : (
                            <span className="pill-danger">Pendente</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="font-semibold">
                    <tr className="bg-slate-50">
                      <td colSpan={2} className="text-right">Totais:</td>
                      <td>{resultado.total_pecas}</td>
                      <td>{formatBRL(resultado.total_avulso)}</td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            <section className="card">
              <h2 className="mb-4 text-base">
                Resumo — {mesNome} {ano}
                {resultado.periodo_inicio && (
                  <span className="ml-2 text-sm font-normal text-slate-500">
                    ({fmtData(resultado.periodo_inicio)} a {fmtData(resultado.periodo_fim)})
                  </span>
                )}
              </h2>
              <div className="space-y-2 text-sm">
                {isFixo && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        Pacote ({resultado.pacote}) — {resultado.total_pecas}/{resultado.quantidade_pacote} peças
                      </span>
                      {resultado.antecipado ? (
                        <span className="font-medium text-emerald-700">
                          {formatBRL(resultado.preco_pacote)} — pago antecipadamente
                        </span>
                      ) : (
                        <span className="font-medium">{formatBRL(resultado.preco_pacote)}</span>
                      )}
                    </div>
                    {resultado.excedente_pecas > 0 && (
                      <div className="flex justify-between text-amber-700">
                        <span>
                          Excedente ({resultado.excedente_pecas} peça{resultado.excedente_pecas !== 1 ? 's' : ''})
                        </span>
                        <span className="font-medium">{formatBRL(resultado.valor_excedente)}</span>
                      </div>
                    )}
                    {resultado.total_avulso > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-600">Peças avulsas</span>
                        <span className="font-medium">{formatBRL(resultado.total_avulso)}</span>
                      </div>
                    )}
                  </>
                )}
                {resultado.valor_pago == null ? (
                  <div className="flex items-center justify-between gap-4">
                    <label htmlFor="taxa-entrega" className="text-slate-600">
                      Taxa de entrega (R$)
                    </label>
                    <input
                      id="taxa-entrega"
                      type="text"
                      inputMode="decimal"
                      className="input w-32 text-right"
                      value={taxaEntrega}
                      onChange={(e) => setTaxaEntrega(e.target.value)}
                      onBlur={() => setTaxaEntrega(fmtDecimal(Math.max(0, valorTaxa)))}
                    />
                  </div>
                ) : (
                  valorTaxa > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">Taxa de entrega</span>
                      <span className="font-medium">{formatBRL(valorTaxa)}</span>
                    </div>
                  )
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold">
                  <span>
                    {resultado.antecipado ? 'A cobrar (excedente + avulsas + entrega)' : 'Total do Mês'}
                  </span>
                  <span>{formatBRL(totalComTaxa)}</span>
                </div>
                {resultado.valor_pago != null && (
                  <div className="flex justify-between text-emerald-700">
                    <span className="font-medium">Valor pago</span>
                    <span className="font-semibold">{formatBRL(resultado.valor_pago)}</span>
                  </div>
                )}
              </div>
              {(pendente || resultado.valor_pago != null) && (
                <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-4">
                  {resultado.valor_pago != null && (
                    <button
                      className="btn-secondary"
                      onClick={editarFechamento}
                      disabled={loadingFechar}
                    >
                      Editar Valor Pago
                    </button>
                  )}
                  {pendente && (
                    <button
                      className="btn-primary"
                      onClick={realizarFechamento}
                      disabled={loadingFechar}
                    >
                      {loadingFechar ? 'Fechando…' : 'Realizar Fechamento'}
                    </button>
                  )}
                </div>
              )}
            </section>
          </>
        )
      ) : null}
    </>
  );
}
