import type { Indicator } from "./data";

/*
  The one line under an indicator's title.

  The publisher's definition is written to be complete: it names the base year,
  the compiler and the fiscal calendar. That belongs in "Sources and
  methodology", where it is printed in full. Under the title a reader needs to
  know what the number is, in a sentence short enough to read on a phone.
  introductions.test.ts holds every indicator to that length, so a new one with
  a long definition needs a line here.
*/
export const LONGEST_INTRODUCTION = 20;

const introductions: Partial<Record<string, string>> = {
  literacy_rate: "Share of people aged five and older who can read and write.",
  population: "The census counts residents. Figures for later years are projections.",
  projected_population:
    "How many people the National Statistics Office expects in Nepal to 2051.",
  moved_within_nepal_rate:
    "Share of residents whose last home was in another local government of Nepal.",
  population_5plus: "People aged five and over, the base for the literacy rate.",
  absent_population_abroad:
    "People abroad on census day, as reported by their households in Nepal.",
  hor_fptp_elected_member: "Who won each of the 165 directly elected seats in 2026.",
  hor_fptp_votes_received: "Winning votes and margins in all 165 constituencies, 2026.",
  hor_pr_vote_share_pct: "Each party’s share of the proportional vote in 2026.",
  hor_pr_votes_received: "Proportional votes for each party in 2026.",
  hor_fptp_seats_won: "How the 165 directly elected seats were divided in 2026.",
  maternal_mortality_ratio:
    "Estimated deaths in pregnancy or within 42 days of its end, per 100,000 live births.",
  life_expectancy_at_birth:
    "How long a newborn would live if current death rates stayed the same.",
  cpi_inflation_fiscal_year: "Average change in consumer prices over a fiscal year.",
  current_account_balance_pct_gdp:
    "Trade, income and transfers with other countries, money in less money out.",
  current_account_balance_usd:
    "Trade, income and transfers with other countries, money in less money out.",
  gdp_growth_real: "Change in GDP over a fiscal year, after removing inflation.",
  gni_current_npr: "GDP plus net income from abroad, at current prices.",
  exports_goods_services_pct_gdp: "Goods and services sold abroad, as a share of GDP.",
  imports_goods_services_pct_gdp:
    "Goods and services bought from abroad, as a share of GDP.",
  government_consumption_pct_gdp_fiscal_year:
    "Government spending on goods and services, as a share of GDP.",
  gross_capital_formation_pct_gdp:
    "Investment in fixed assets and inventories, as a share of GDP.",
  gross_domestic_saving_pct_gdp: "GDP that is not consumed, as a share of GDP.",
  gross_national_saving_pct_gdp:
    "Domestic saving plus income and transfers from abroad, including remittances.",
  gva_growth_agriculture:
    "Yearly change in farming, forestry and fishing output, after removing inflation.",
  gva_growth_industry: "Yearly change in industrial output, after removing inflation.",
  gva_growth_services: "Yearly change in services output, after removing inflation.",
  gva_share_agriculture:
    "Farming, forestry and fishing as a share of gross value added, not of GDP.",
  gva_share_industry:
    "Industry, including construction and energy, as a share of gross value added.",
  gva_share_services: "Services as a share of gross value added.",
  private_consumption_pct_gdp:
    "Spending by households and the non-profits that serve them, as a share of GDP.",
  merchandise_exports_npr: "Goods sold abroad, at current prices.",
  merchandise_imports_npr:
    "Goods bought from abroad, at current prices, with freight and insurance.",
  merchandise_trade_balance_npr:
    "Goods exported less goods imported. Below zero is a deficit.",
  local_government_expenditure:
    "What local governments spent, from grants and their own revenue.",
  retail_food_price: "What shoppers pay for everyday foods in 25 market towns.",
  poverty_rate: "People whose household consumes less than the national poverty line.",
  health_facilities: "Public and private facilities on the government’s registry.",
  rainfall_annual: "How much rain falls, where and when, since 1981.",
  disaster_deaths: "Deaths, injuries and houses destroyed, from the national register.",
  gdp_current_npr: "Goods and services produced each fiscal year, at current prices.",
  federal_transfers_to_local_governments:
    "What Nepal sets aside for local governments, and what it releases.",
  secondary_income_credit_usd:
    "Transfers received from abroad, mostly workers’ remittances.",
};

export function introductionOf(ind: Pick<Indicator, "indicator_id" | "definition">) {
  return introductions[ind.indicator_id] ?? ind.definition ?? undefined;
}
