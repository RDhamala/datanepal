import type { Indicator } from "./data";

/*
  The one line under an indicator's title.

  The publisher's definition is written to be complete: it names the base year,
  the compiler and the fiscal calendar. That belongs in "Sources and
  methodology", where it is printed in full. Under the title a reader needs to
  know what the number is, in one line: short enough to fit a phone, not only
  a computer, without wrapping.
  introductions.test.ts holds every indicator to that length, so a new one with
  a long definition needs a line here.
*/
export const LONGEST_INTRODUCTION = 45;

const introductions: Partial<Record<string, string>> = {
  households: "Households, with institutions counted.",
  literacy_rate: "People aged 5+ who can read and write.",
  population: "Years after the census are projections.",
  population_5plus: "The base for the literacy rate.",
  absent_population_abroad: "Reported by their households in Nepal.",
  hor_fptp_elected_member: "Who won each of the 165 direct seats in 2026.",
  hor_fptp_votes_received: "Winning votes and margins in 165 seats, 2026.",
  hor_pr_vote_share_pct: "Each party’s share of proportional votes.",
  moved_within_nepal_rate: "Last home was in another local government.",
  projected_population: "Official projections of residents to 2051.",
  hor_pr_votes_received: "Proportional votes for each party in 2026.",
  hor_fptp_seats_won: "How the 165 direct seats were won in 2026.",
  maternal_mortality_ratio: "Women who die from pregnancy or childbirth.",
  life_expectancy_at_birth: "Years a newborn would live at current rates.",
  cpi_inflation_fiscal_year: "Yearly change in consumer prices.",
  current_account_balance_pct_gdp: "Money coming in less money going out.",
  current_account_balance_usd: "Money coming in less money going out.",
  gdp_growth_real: "Yearly change in GDP, after inflation.",
  gni_current_npr: "GDP plus net income from abroad.",
  exports_goods_services_pct_gdp: "Goods and services sold abroad.",
  imports_goods_services_pct_gdp: "Goods and services bought from abroad.",
  government_consumption_pct_gdp_fiscal_year: "Day-to-day spending, as a share of GDP.",
  gross_capital_formation_pct_gdp: "Money invested, as a share of GDP.",
  gross_domestic_saving_pct_gdp: "The part of GDP that is not consumed.",
  gross_national_saving_pct_gdp: "Domestic saving plus money from abroad.",
  gva_growth_agriculture: "Change in farming output, after inflation.",
  gva_growth_industry: "Change in industrial output, after inflation.",
  gva_growth_services: "Change in services output, after inflation.",
  gva_share_agriculture: "Farming’s share of gross value added.",
  gva_share_industry: "Industry’s share of gross value added.",
  gva_share_services: "Services’ share of gross value added.",
  private_consumption_pct_gdp: "What households spend, as a share of GDP.",
  merchandise_exports_npr: "Goods sold abroad, at current prices.",
  workers_remittances_npr: "Money Nepalis working abroad send home.",
  current_account_balance_npr: "Money coming in less money going out.",
  balance_of_payments_npr: "Change in Nepal’s net foreign assets.",
  cpi_inflation_monthly: "Price change on the same month a year ago.",
  foreign_exchange_reserves_usd: "Foreign currency held, in US dollars.",
  foreign_exchange_reserves_import_months: "Months of imports the reserves would buy.",
  merchandise_imports_npr: "Goods bought, with freight and insurance.",
  merchandise_trade_balance_npr: "Exports less imports of goods.",
  local_government_expenditure: "Spent by local governments, from any source.",
  retail_food_price: "What shoppers pay in 25 market towns.",
  poverty_rate: "People below the national poverty line.",
  health_facilities: "Public and private, on the official register.",
  schools: "Community and private, grades 1 to 12.",
  school_students: "Grades 1 to 12, counted where they study.",
  community_school_teachers: "Teachers in government-funded schools.",
  community_school_students_per_teacher: "Community schools, by band of grades.",
  rainfall_annual: "How much rain falls, and when, since 1981.",
  disaster_deaths: "Deaths, injuries and homes destroyed.",
  gdp_current_npr: "Goods and services, at current prices.",
  federal_transfers_to_local_governments: "Money set aside, and money released.",
  gdp_per_capita_usd: "GDP divided by population.",
  remittances_received_usd: "Money sent home from abroad.",
  under5_mortality_rate: "Children who die before turning five.",
  immunization_dpt_rate: "Children aged 12 to 23 months, vaccinated.",
  agriculture_value_added_pct_gdp: "Farming, forestry and fishing’s part of GDP.",
  agricultural_land_pct: "Land used for crops and pasture.",
  cereal_yield_kg_per_ha: "Cereal harvested per hectare.",
  food_production_index: "Food produced. 2014 to 2016 equals 100.",
  internet_users_pct: "People online in the last three months.",
  mobile_subscriptions_per100: "One person can have several.",
  clean_cooking_fuel_access_pct: "People who cook mainly with clean fuels.",
  protected_areas_pct: "Share of the country that is protected.",
  pm25_air_pollution: "Average exposure to fine particles.",
  co2_emissions_per_capita: "Per person, excluding land use.",
  unemployment_rate: "Workforce without a job and looking for one.",
  labor_force_participation_rate: "People aged 15+ working or seeking work.",
  agriculture_employment_pct: "Share of workers who work in farming.",
  female_male_labor_participation_ratio: "Women’s rate as a percentage of men’s.",
  tax_revenue_pct_gdp: "Taxes collected, as a share of GDP.",
  government_revenue_pct_gdp: "Taxes and other income, as a share of GDP.",
  government_consumption_pct_gdp: "Day-to-day spending, as a share of GDP.",
  government_debt_pct_gdp: "Central government debt outstanding.",
  cpi_inflation_annual: "Yearly change in consumer prices.",
  remittances_percent_gdp: "Money sent home, as a share of GDP.",
  literate_population: "People aged 5+ who can read and write.",
  electricity_access_pct: "Share of people with electricity.",
  forest_area_pct: "Share of land that is forest.",
  secondary_income_credit_usd: "Mostly money sent home by workers.",
};

export function introductionOf(ind: Pick<Indicator, "indicator_id" | "definition">) {
  return introductions[ind.indicator_id] ?? ind.definition ?? undefined;
}
