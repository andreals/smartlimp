package financeiro

import (
	"database/sql"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/forint/smartlimp-backend/internal/httpx"
)

type ClienteFechamento struct {
	ID       int64  `json:"id"`
	Nome     string `json:"nome"`
	Celular  string `json:"celular"`
	Telefone string `json:"telefone"`
	Bairro   string `json:"bairro"`
}

func (h *Handler) ClientesFechamento(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	mes, errMes := strconv.Atoi(strings.TrimSpace(q.Get("mes")))
	ano, errAno := strconv.Atoi(strings.TrimSpace(q.Get("ano")))
	tipoCliente := strings.TrimSpace(q.Get("tipo_cliente"))

	if errMes != nil || errAno != nil || mes < 1 || mes > 12 || ano < 2000 {
		httpx.JSON(w, http.StatusOK, []ClienteFechamento{})
		return
	}

	// Busca de forma ampla (início do mês anterior até o fim do mês selecionado) e filtra
	// pelo período de fechamento de cada cliente, que pode seguir o dia de vencimento.
	primeiro := time.Date(ano, time.Month(mes), 1, 0, 0, 0, 0, time.Local)
	buscaInicio := primeiro.AddDate(0, -1, 0).Format("2006-01-02")
	buscaFim := primeiro.AddDate(0, 1, -1).Format("2006-01-02")

	rows, err := h.db.Query(`
		SELECT DISTINCT cl.id, cl.nome,
		       COALESCE(cl.celular, ''), COALESCE(cl.telefone, ''), COALESCE(cl.bairro, ''),
		       cl.tipo::text, COALESCE(cl.dia_vencimento, 0), TO_CHAR(c.data, 'YYYY-MM-DD')
		FROM comandas c
		JOIN clientes cl ON c.id_cliente = cl.id
		WHERE c.data BETWEEN $1 AND $2
		  AND ($3 = '' OR cl.tipo::text = $3)
		ORDER BY cl.nome, cl.id
	`, buscaInicio, buscaFim, tipoCliente)
	if err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, "erro ao consultar clientes", err)
		return
	}
	defer rows.Close()

	out := []ClienteFechamento{}
	incluidos := map[int64]bool{}
	for rows.Next() {
		var (
			c             ClienteFechamento
			tipo, data    string
			diaVencimento int64
		)
		if err := rows.Scan(&c.ID, &c.Nome, &c.Celular, &c.Telefone, &c.Bairro, &tipo, &diaVencimento, &data); err != nil {
			httpx.Error(w, r, http.StatusInternalServerError, "erro ao ler clientes", err)
			return
		}
		if incluidos[c.ID] {
			continue
		}
		inicio, fim := periodoFechamento(ano, mes, tipo, diaVencimento)
		if data < inicio || data > fim {
			continue
		}
		incluidos[c.ID] = true
		out = append(out, c)
	}
	if err := rows.Err(); err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, "erro ao ler clientes", err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

type FechamentoComanda struct {
	ID               int64   `json:"id"`
	Numero           int64   `json:"numero"`
	Data             string  `json:"data"`
	Quantidade       int64   `json:"quantidade"`
	ValorAvulso      float64 `json:"valor_avulso"`
	EfetuouPagamento string  `json:"efetuou_pagamento"`
}

type FechamentoOut struct {
	Cliente          string              `json:"cliente"`
	TipoCliente      string              `json:"tipo_cliente"`
	Pacote           string              `json:"pacote"`
	PrecoPacote      float64             `json:"preco_pacote"`
	Antecipado       bool                `json:"antecipado"`
	PeriodoInicio    string              `json:"periodo_inicio"`
	PeriodoFim       string              `json:"periodo_fim"`
	QuantidadePacote int64               `json:"quantidade_pacote"`
	Comandas         []FechamentoComanda `json:"comandas"`
	TotalPecas       int64               `json:"total_pecas"`
	TotalAvulso      float64             `json:"total_avulso"`
	ExcedentePecas   int64               `json:"excedente_pecas"`
	ValorExcedente   float64             `json:"valor_excedente"`
	Total            float64             `json:"total"`
	ValorPago        *float64            `json:"valor_pago"`
	TaxaEntrega      float64             `json:"taxa_entrega"`
}

func (h *Handler) Fechamento(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	idCliente := strings.TrimSpace(q.Get("id_cliente"))
	mes, errMes := strconv.Atoi(strings.TrimSpace(q.Get("mes")))
	ano, errAno := strconv.Atoi(strings.TrimSpace(q.Get("ano")))

	if idCliente == "" || errMes != nil || errAno != nil || mes < 1 || mes > 12 || ano < 2000 {
		httpx.JSON(w, http.StatusOK, FechamentoOut{Comandas: []FechamentoComanda{}})
		return
	}

	var (
		clienteNome      string
		clienteTipo      string
		precoPacote      float64
		tipoPacote       string
		nomePacote       string
		quantidadePacote int64
		antecipado       string
		diaVencimento    int64
	)
	err := h.db.QueryRow(`
		SELECT cl.nome, cl.tipo::text,
		       COALESCE(pk.preco, 0)::float8, COALESCE(pk.tipo::text, ''), COALESCE(pk.nome, ''),
		       COALESCE(pk.quantidade, 0), cl.antecipado::text, COALESCE(cl.dia_vencimento, 0)
		FROM clientes cl
		LEFT JOIN pacotes pk ON cl.id_pacote = pk.id
		WHERE cl.id = $1
	`, idCliente).Scan(&clienteNome, &clienteTipo, &precoPacote, &tipoPacote, &nomePacote, &quantidadePacote, &antecipado, &diaVencimento)
	if err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, "cliente "+idCliente+": "+err.Error())
		return
	}

	isFixo := clienteTipo == "fixo" && tipoPacote != ""
	dataInicio, dataFim := periodoFechamento(ano, mes, clienteTipo, diaVencimento)

	var rows *sql.Rows
	if isFixo {
		rows, err = h.db.Query(`
			SELECT c.id, c.numero, TO_CHAR(c.data, 'DD/MM/YYYY'),
			    COALESCE(SUM(CASE WHEN p.entra_pacote = 'S' AND cp.tipo::text = $3 THEN cp.quantidade ELSE 0 END), 0),
			    COALESCE(SUM(CASE WHEN p.entra_pacote = 'N' OR cp.tipo::text != $3 THEN cp.quantidade * cp.valor_peca ELSE 0 END), 0)::float8,
			    c.efetuou_pagamento
			FROM comandas c
			JOIN comanda_pecas cp ON c.id = cp.id_comanda
			JOIN pecas p ON cp.id_peca = p.id
			WHERE c.id_cliente = $1 AND c.data BETWEEN $2 AND $4
			GROUP BY c.id, c.numero, c.data, c.efetuou_pagamento
			ORDER BY c.data
		`, idCliente, dataInicio, tipoPacote, dataFim)
	} else {
		rows, err = h.db.Query(`
			SELECT c.id, c.numero, TO_CHAR(c.data, 'DD/MM/YYYY'),
			    COALESCE(SUM(cp.quantidade), 0),
			    COALESCE(SUM(cp.quantidade * cp.valor_peca), 0)::float8,
			    c.efetuou_pagamento
			FROM comandas c
			JOIN comanda_pecas cp ON c.id = cp.id_comanda
			WHERE c.id_cliente = $1 AND c.data BETWEEN $2 AND $3
			GROUP BY c.id, c.numero, c.data, c.efetuou_pagamento
			ORDER BY c.data
		`, idCliente, dataInicio, dataFim)
	}
	if err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, "erro ao consultar fechamento", err)
		return
	}
	defer rows.Close()

	out := FechamentoOut{
		Cliente:          clienteNome,
		TipoCliente:      clienteTipo,
		Pacote:           nomePacote,
		PrecoPacote:      precoPacote,
		QuantidadePacote: quantidadePacote,
		Antecipado:       isFixo && antecipado == "S",
		PeriodoInicio:    dataInicio,
		PeriodoFim:       dataFim,
		Comandas:         []FechamentoComanda{},
	}

	var totalPecas int64
	var totalAvulso float64

	for rows.Next() {
		var c FechamentoComanda
		if err := rows.Scan(&c.ID, &c.Numero, &c.Data, &c.Quantidade, &c.ValorAvulso, &c.EfetuouPagamento); err != nil {
			httpx.Error(w, r, http.StatusInternalServerError, "erro ao ler fechamento", err)
			return
		}
		totalPecas += c.Quantidade
		totalAvulso += c.ValorAvulso
		out.Comandas = append(out.Comandas, c)
	}

	out.TotalPecas = totalPecas
	out.TotalAvulso = totalAvulso

	var valorExcedente float64
	if isFixo && quantidadePacote > 0 && totalPecas > quantidadePacote {
		excedente := totalPecas - quantidadePacote
		valorUnitario := precoPacote / float64(quantidadePacote)
		valorExcedente = float64(excedente) * valorUnitario
		out.ExcedentePecas = excedente
		out.ValorExcedente = valorExcedente
	}

	if isFixo && out.Antecipado {
		out.Total = totalAvulso + valorExcedente
	} else if isFixo {
		out.Total = precoPacote + totalAvulso + valorExcedente
	} else {
		out.Total = totalAvulso
	}

	var vp sql.NullFloat64
	_ = h.db.QueryRow(`
		SELECT valor_pago, taxa_entrega::float8 FROM fechamentos WHERE id_cliente = $1 AND mes = $2 AND ano = $3
	`, idCliente, mes, ano).Scan(&vp, &out.TaxaEntrega)
	if vp.Valid {
		v := vp.Float64
		out.ValorPago = &v
	}

	httpx.JSON(w, http.StatusOK, out)
}

func (h *Handler) Fechar(w http.ResponseWriter, r *http.Request) {
	type payload struct {
		IDCliente   int64    `json:"id_cliente"`
		Mes         int      `json:"mes"`
		Ano         int      `json:"ano"`
		ValorPago   *float64 `json:"valor_pago"`
		TaxaEntrega float64  `json:"taxa_entrega"`
	}
	var p payload
	if err := httpx.Decode(r, &p); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, "payload inválido")
		return
	}
	if p.IDCliente == 0 || p.Mes < 1 || p.Mes > 12 || p.Ano < 2000 {
		httpx.Error(w, r, http.StatusBadRequest, "parâmetros inválidos")
		return
	}
	if p.TaxaEntrega < 0 {
		httpx.Error(w, r, http.StatusBadRequest, "taxa de entrega inválida")
		return
	}

	var (
		clienteTipo   string
		diaVencimento int64
	)
	if err := h.db.QueryRow(`
		SELECT tipo::text, COALESCE(dia_vencimento, 0)
		FROM clientes WHERE id = $1
	`, p.IDCliente).Scan(&clienteTipo, &diaVencimento); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, "cliente inválido")
		return
	}
	dataInicio, dataFim := periodoFechamento(p.Ano, p.Mes, clienteTipo, diaVencimento)

	tx, err := h.db.Begin()
	if err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, "erro ao iniciar transação", err)
		return
	}
	defer tx.Rollback()

	if _, err = tx.Exec(`
		UPDATE comandas
		SET efetuou_pagamento = 'S'
		WHERE id_cliente = $1 AND data BETWEEN $2 AND $3 AND efetuou_pagamento = 'N'
	`, p.IDCliente, dataInicio, dataFim); err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, "erro ao realizar fechamento", err)
		return
	}

	if p.ValorPago != nil {
		if _, err = tx.Exec(`
			INSERT INTO fechamentos(id_cliente, mes, ano, valor_pago, taxa_entrega)
			VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (id_cliente, mes, ano)
			DO UPDATE SET valor_pago = EXCLUDED.valor_pago, taxa_entrega = EXCLUDED.taxa_entrega, data_registro = NOW()
		`, p.IDCliente, p.Mes, p.Ano, *p.ValorPago, p.TaxaEntrega); err != nil {
			httpx.Error(w, r, http.StatusInternalServerError, "erro ao registrar valor pago", err)
			return
		}
	}

	if err = tx.Commit(); err != nil {
		httpx.Error(w, r, http.StatusInternalServerError, "erro ao confirmar fechamento", err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

// periodoFechamento: fixo (antecipado ou não) com dia de vencimento > 1 fecha do dia de vencimento
// do mês anterior até o dia anterior ao vencimento do mês selecionado.
// Demais casos usam o mês civil.
func periodoFechamento(ano, mes int, tipo string, diaVencimento int64) (inicio, fim string) {
	if tipo == "fixo" && diaVencimento > 1 && diaVencimento <= 31 {
		venc := vencimentoNoMes(ano, time.Month(mes), int(diaVencimento))
		prev := time.Date(ano, time.Month(mes), 1, 0, 0, 0, 0, time.Local).AddDate(0, -1, 0)
		ini := vencimentoNoMes(prev.Year(), prev.Month(), int(diaVencimento))
		return ini.Format("2006-01-02"), venc.AddDate(0, 0, -1).Format("2006-01-02")
	}
	first := time.Date(ano, time.Month(mes), 1, 0, 0, 0, 0, time.Local)
	return first.Format("2006-01-02"), first.AddDate(0, 1, -1).Format("2006-01-02")
}

func vencimentoNoMes(ano int, mes time.Month, dia int) time.Time {
	if dim := time.Date(ano, mes+1, 0, 0, 0, 0, 0, time.Local).Day(); dia > dim {
		dia = dim
	}
	return time.Date(ano, mes, dia, 0, 0, 0, 0, time.Local)
}
