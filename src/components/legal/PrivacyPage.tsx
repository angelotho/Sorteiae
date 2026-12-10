import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { STORAGE_KEYS } from '@/lib/legal';
import { LegalLayout } from './LegalLayout';

function EraseData() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="mt-1 rounded-full hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive" onClick={() => setOpen(true)}>
        <Trash2 />
        Apagar meus dados deste navegador
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Apagar todos os dados?"
        description="Participantes, configurações, histórico, rodadas, preferência de tema e a sessão da conta salvos neste navegador serão apagados. Sua conta e os sorteios salvos nela continuam existindo. Não é possível desfazer."
        confirmLabel="Apagar tudo"
        onConfirm={() => {
          try {
            STORAGE_KEYS.forEach((k) => localStorage.removeItem(k));
          } catch {
            /* armazenamento bloqueado: não há o que apagar */
          }
          window.location.hash = '#/';
          window.location.reload();
        }}
      />
    </>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout
      title="Política de Privacidade"
      intro="O Sorteiaê foi feito para funcionar sem saber quem você é. A conta é opcional e serve só para guardar listas de nomes. Esta política explica, em linguagem direta, quais informações passam pelo site, onde ficam guardadas e como você controla tudo isso, em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018, LGPD)."
      sections={[
        {
          id: 'resumo',
          title: 'Resumo',
          body: (
            <ul>
              <li>Para sortear, você não precisa de cadastro, login ou e-mail.</li>
              <li>Sem conta, nomes, números e resultados ficam somente no seu aparelho e nada é enviado a servidores.</li>
              <li>
                Se você criar uma conta (opcional), guardamos seu e-mail, sua senha protegida e as listas que você salvar em
                Meus sorteios. Os resultados dos sorteios nunca vão para o servidor.
              </li>
              <li>Você pode excluir a conta e tudo o que ela guarda a qualquer momento, pelo próprio site.</li>
              <li>Não usamos cookies, ferramentas de análise, anúncios ou rastreadores.</li>
            </ul>
          ),
        },
        {
          id: 'dados',
          title: 'Quais informações passam pelo site',
          body: (
            <>
              <p>Ao usar o Sorteiaê, você pode informar:</p>
              <ul>
                <li>nomes de participantes, que podem ser seus ou de outras pessoas;</li>
                <li>intervalos e quantidades para sorteios de números;</li>
                <li>preferências, como o tema claro ou escuro e as regras do sorteio.</li>
              </ul>
              <p>
                Essas informações são processadas pelo próprio navegador, no seu aparelho. O sorteio é calculado ali mesmo,
                com o gerador criptográfico do navegador (Web Crypto), com ou sem conta. Nenhum servidor participa do
                resultado.
              </p>
            </>
          ),
        },
        {
          id: 'conta',
          title: 'Conta e Meus sorteios (opcional)',
          body: (
            <>
              <p>Se você decidir criar uma conta, o Sorteiaê passa a guardar em servidor:</p>
              <ul>
                <li>seu e-mail, usado para entrar, confirmar a conta e recuperar a senha;</li>
                <li>sua senha, guardada apenas na forma de um código irreversível (hash), que ninguém consegue ler;</li>
                <li>
                  os sorteios que você salvar em Meus sorteios: o nome que você deu, a lista de participantes, a quantidade
                  de vencedores e a regra de repetição, com as datas de criação, alteração e último uso.
                </li>
              </ul>
              <p>
                A finalidade é uma só: permitir que você entre na sua conta e reutilize suas listas em qualquer aparelho. O
                tratamento se apoia na execução do serviço que você mesmo pediu ao criar a conta (art. 7º, V, da LGPD). Não
                usamos esses dados para publicidade, perfis ou qualquer outro fim.
              </p>
              <p>
                Os dados ficam guardados até você excluir um sorteio salvo ou a conta inteira. Ao excluir a conta, em Conta
                → Excluir conta, o e-mail, a senha e todos os sorteios salvos são apagados de forma definitiva.
              </p>
            </>
          ),
        },
        {
          id: 'armazenamento',
          title: 'O que fica salvo no seu navegador',
          body: (
            <>
              <p>
                Para que você não perca seu trabalho ao recarregar a página, o Sorteiaê usa o armazenamento local do
                navegador (<code>localStorage</code>) para guardar a lista de participantes, as configurações, o histórico
                dos últimos 200 sorteios, o estado da rodada atual, uma cópia das últimas 20 rodadas encerradas (para que você
                possa retomá-las), um sorteio em andamento e o tema escolhido. Se você
                entrar numa conta, o navegador também guarda a sessão (para você continuar conectado) e qual sorteio salvo
                está na tela.
              </p>
              <p>
                Esses dados não saem do seu aparelho e não são acessíveis por outros sites. Eles ficam salvos até que você os
                apague. Para isso, você pode:
              </p>
              <ul>
                <li>usar “Limpar lista” e “Limpar histórico” dentro do próprio Sorteiaê;</li>
                <li>limpar os dados de navegação do seu navegador;</li>
                <li>usar o botão abaixo, que apaga de uma vez tudo o que o Sorteiaê guardou neste navegador.</li>
              </ul>
              <EraseData />
            </>
          ),
        },
        {
          id: 'cookies',
          title: 'Cookies e rastreamento',
          body: (
            <p>
              O Sorteiaê não usa cookies, pixels, ferramentas de análise de audiência, anúncios ou qualquer forma de
              rastreamento. As fontes e imagens do site são servidas junto com ele. A única chamada a outro serviço é a do
              servidor de contas, e só acontece quando você usa uma conta.
            </p>
          ),
        },
        {
          id: 'hospedagem',
          title: 'Hospedagem, servidores e registros técnicos',
          body: (
            <>
              <p>
                O site é hospedado pela Vercel. As contas e os sorteios salvos ficam no Supabase, em servidores localizados em
                São Paulo, e os e-mails da conta (confirmação e nova senha) são enviados por esse mesmo serviço. Esses
                fornecedores tratam os dados apenas para operar o Sorteiaê, conforme as instruções desta política.
              </p>
              <p>
                Para entregar as páginas do site, o provedor de hospedagem pode registrar automaticamente informações técnicas
                de acesso, como endereço IP, data e hora, navegador e página solicitada. Esses registros são tratados pelo
                provedor para operar e proteger o serviço, conforme as regras dele e o Marco Civil da Internet
                (Lei nº 12.965/2014). Eles nunca incluem os resultados dos seus sorteios.
              </p>
            </>
          ),
        },
        {
          id: 'terceiros',
          title: 'Nomes de outras pessoas',
          body: (
            <p>
              Ao incluir nomes de terceiros num sorteio, você é responsável por esse uso. Sem conta, esses nomes ficam apenas
              no seu aparelho; se você salvar a lista em Meus sorteios, ela fica guardada na sua conta, visível só para você.
              Recomendamos não incluir informações além do necessário para identificar os participantes, como documentos,
              telefones ou dados sensíveis.
            </p>
          ),
        },
        {
          id: 'compartilhamento',
          title: 'Compartilhamento',
          body: (
            <p>
              O Sorteiaê não vende, aluga nem compartilha dados. Um resultado só sai do seu aparelho quando você mesmo decide,
              por exemplo ao usar “Copiar resultado” e colar em outro lugar.
            </p>
          ),
        },
        {
          id: 'seguranca',
          title: 'Segurança',
          body: (
            <p>
              Sem conta, os dados ficam protegidos pelas mesmas medidas de segurança do seu aparelho e navegador. Com conta, a
              comunicação com o servidor é criptografada (HTTPS) e cada conta só consegue ler e alterar os próprios sorteios
              salvos. Em computadores compartilhados, saia da conta e apague os dados ao terminar.
            </p>
          ),
        },
        {
          id: 'direitos',
          title: 'Seus direitos',
          body: (
            <p>
              A LGPD garante a você direitos como confirmação, acesso, correção e eliminação de dados. Você exerce esses
              direitos diretamente no Sorteiaê: os dados do aparelho estão visíveis e editáveis na interface; com conta, seus
              sorteios salvos aparecem em Meus sorteios, onde podem ser renomeados, atualizados ou excluídos, e a conta
              inteira pode ser excluída em Conta → Excluir conta.
            </p>
          ),
        },
        {
          id: 'criancas',
          title: 'Crianças e adolescentes',
          body: (
            <p>
              A conta do Sorteiaê é destinada a maiores de 18 anos ou a quem tiver autorização de um responsável. Ao usar nomes
              de crianças ou adolescentes em sorteios, recomendamos que isso seja feito por um responsável.
            </p>
          ),
        },
        {
          id: 'alteracoes',
          title: 'Alterações nesta política',
          body: (
            <p>
              Se o funcionamento do Sorteiaê mudar de forma que afete a privacidade, esta política será atualizada e a data no
              topo da página será alterada.
            </p>
          ),
        },
      ]}
    />
  );
}
