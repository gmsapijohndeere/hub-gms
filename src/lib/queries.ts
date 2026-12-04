import { queryOptions } from "@tanstack/react-query";
import * as api from "./api";

export const fazendasQuery = queryOptions({ queryKey: ["fazendas"], queryFn: api.listFazendas });
export const talhoesQuery = queryOptions({ queryKey: ["talhoes"], queryFn: api.listTalhoes });
export const culturasQuery = queryOptions({ queryKey: ["culturas"], queryFn: api.listCulturas });
export const variedadesQuery = queryOptions({ queryKey: ["variedades"], queryFn: api.listVariedades });
export const produtosQuery = queryOptions({ queryKey: ["produtos"], queryFn: api.listProdutos });
export const safrasQuery = queryOptions({ queryKey: ["safras"], queryFn: api.listSafras });
