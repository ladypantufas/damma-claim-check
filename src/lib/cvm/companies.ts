// CVM registration of the companies the content names (15/12/2026, Bianca: "CVM nos dois blocos").
// Source: CVM open data, "Cadastro de companhias abertas" (cad_cia_aberta.csv),
// https://dados.cvm.gov.br/dataset/cia_aberta-cad. Read on 15/12/2026; one row per company,
// the BOLSA row when there are two. Only Brazilian companies of the market-context list: BDRs are
// foreign issuers and are not in this file. An official record of the company itself: context in
// the journalistic block, never a verdict on the content.

import { companiesIn } from "../market-br/companies";
import { tr, type ReportLang } from "../lang";

export const CVM_COMPANIES_AS_OF = "2026-12-15";
export const CVM_COMPANIES_SOURCE = "CVM, Cadastro de companhias abertas (dados abertos)";

export interface CvmCompany {
  cnpj: string;
  name: string;
  cd_cvm: string;
  sector: string;
  status: string;
  registered_on: string;
  category: string;
}

/** By B3 ticker. Values copied from cad_cia_aberta.csv on 15/12/2026. */
export const CVM_COMPANIES: Record<string, CvmCompany> = {
  PETR4: { cnpj: "33.000.167/0001-01", name: "PETRÓLEO BRASILEIRO S.A. - PETROBRAS", cd_cvm: "9512", sector: "Petróleo e Gás", status: "ATIVO", registered_on: "1977-07-20", category: "Categoria A" },
  VALE3: { cnpj: "33.592.510/0001-54", name: "VALE S.A.", cd_cvm: "4170", sector: "Extração Mineral", status: "ATIVO", registered_on: "1970-01-02", category: "Categoria A" },
  ITUB4: { cnpj: "60.872.504/0001-23", name: "ITAÚ UNIBANCO HOLDING S.A.", cd_cvm: "19348", sector: "Bancos", status: "ATIVO", registered_on: "2002-12-30", category: "Categoria A" },
  BBDC4: { cnpj: "60.746.948/0001-12", name: "BANCO BRADESCO S.A.", cd_cvm: "906", sector: "Bancos", status: "ATIVO", registered_on: "1977-07-20", category: "Categoria A" },
  BBAS3: { cnpj: "00.000.000/0001-91", name: "BANCO DO BRASIL S.A.", cd_cvm: "1023", sector: "Bancos", status: "ATIVO", registered_on: "1977-07-20", category: "Categoria A" },
  ABEV3: { cnpj: "07.526.557/0001-00", name: "AMBEV S.A.", cd_cvm: "23264", sector: "Bebidas e Fumo", status: "ATIVO", registered_on: "2013-10-30", category: "Categoria A" },
  MGLU3: { cnpj: "47.960.950/0001-21", name: "MAGAZINE LUIZA SA", cd_cvm: "22470", sector: "Comércio (Atacado e Varejo)", status: "ATIVO", registered_on: "2011-04-28", category: "Categoria A" },
  NATU3: { cnpj: "71.673.990/0001-77", name: "NATURA COSMETICOS SA", cd_cvm: "19550", sector: "Farmacêutico e Higiene", status: "ATIVO", registered_on: "2004-05-21", category: "Categoria A" },
  WEGE3: { cnpj: "84.429.695/0001-11", name: "WEG SA", cd_cvm: "5410", sector: "Emp. Adm. Part. - Máqs., Equip., Veíc. e Peças", status: "ATIVO", registered_on: "1982-02-09", category: "Categoria A" },
  EMBR3: { cnpj: "07.689.002/0001-89", name: "EMBRAER S.A.", cd_cvm: "20087", sector: "Máquinas, Equipamentos, Veículos e Peças", status: "ATIVO", registered_on: "2006-05-23", category: "Categoria A" },
  B3SA3: { cnpj: "09.346.601/0001-25", name: "B3 S.A. - BRASIL, BOLSA, BALCÃO", cd_cvm: "21610", sector: "Bolsas de Valores/Mercadorias e Futuros", status: "ATIVO", registered_on: "2008-08-11", category: "Categoria A" },
};

export interface CvmCompanyLine {
  company: string;
  ticker: string;
  quote: string;
  record: CvmCompany | null;
  source: string;
  detail: string;
}

const br = (iso: string) => iso.split("-").reverse().join("/");

/** One line per company the content names (at most 2, as in the market context). */
export function cvmCompanyLines(text: string, lang: ReportLang = "en"): CvmCompanyLine[] {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  return companiesIn(text).map(({ company, quote }) => {
    const r = CVM_COMPANIES[company.ticker] ?? null;
    const detail = r
      ? t(
          `${company.name}: publicly held company registered with CVM as ${r.name} (CNPJ ${r.cnpj}, CVM code ${r.cd_cvm}), status ${r.status}, ${r.category}, sector ${r.sector}, registered on ${br(r.registered_on)}. Registry read on ${br(CVM_COMPANIES_AS_OF)}.`,
          `${company.name}: companhia aberta registrada na CVM como ${r.name} (CNPJ ${r.cnpj}, código CVM ${r.cd_cvm}), situação ${r.status}, ${r.category}, setor ${r.sector}, registro em ${br(r.registered_on)}. Cadastro lido em ${br(CVM_COMPANIES_AS_OF)}.`,
        )
      : t(
          `${company.name}: traded on B3 as a BDR (${company.ticker}). A foreign issuer is not in the CVM registry of Brazilian publicly held companies.`,
          `${company.name}: negociada na B3 como BDR (${company.ticker}). Emissor estrangeiro não aparece no cadastro de companhias abertas brasileiras da CVM.`,
        );
    return { company: company.name, ticker: company.ticker, quote, record: r, source: CVM_COMPANIES_SOURCE, detail };
  });
}
