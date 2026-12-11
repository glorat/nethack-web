/* Writes the core's monster table as JSON, with numbers for codes; names.mjs swaps in the codes' names. */

#include "hack.h"

/* each monster's PM_ name without the prefix, from the same table */
#define MON(nam, sym, lvl, gen, atk, siz, mr1, mr2, flg1, flg2, flg3, d, col, bn) #bn
static const char *const ids[] = {
#include "monsters.h"
};
#undef MON

static void
str(const char *s)
{
    putchar('"');
    for (; *s; s++) {
        if (*s == '"' || *s == '\\')
            printf("\\%c", *s);
        else if ((unsigned char) *s < 0x20)
            printf("\\u%04x", *s);
        else
            putchar(*s);
    }
    putchar('"');
}

int
main(void)
{
    monst_globals_init();
    printf("[\n");
    for (int pm = LOW_PM; pm < NUMMONS; pm++) {
        const struct permonst *p = &mons[pm];
        char symbol[2] = { def_monsyms[(int) p->mlet].sym, 0 };

        printf("{\"id\":");
        str(ids[pm]);
        printf(",\"name\":");
        str(p->pmnames[NEUTRAL]);
        if (p->pmnames[MALE]) {
            printf(",\"male\":");
            str(p->pmnames[MALE]);
        }
        if (p->pmnames[FEMALE]) {
            printf(",\"female\":");
            str(p->pmnames[FEMALE]);
        }
        printf(",\"symbol\":");
        str(symbol);
        printf(",\"class\":");
        str(def_monsyms[(int) p->mlet].explain);
        printf(",\"level\":%d,\"speed\":%d,\"ac\":%d,\"mr\":%d,\"alignment\":%d,\"difficulty\":%d,\"frequency\":%d"
               ",\"generation\":%d,\"attacks\":[",
               p->mlevel, p->mmove, p->ac, p->mr, p->maligntyp, p->difficulty, p->geno & G_FREQ,
               p->geno & ~G_FREQ);
        for (int a = 0, n = 0; a < NATTK; a++) {
            const struct attack *k = &p->mattk[a];
            if (!k->aatyp && !k->adtyp && !k->damn && !k->damd)
                continue;
            printf("%s[%d,%d,%d,%d]", n++ ? "," : "", k->aatyp, k->adtyp, k->damn, k->damd);
        }
        printf("],\"weight\":%u,\"nutrition\":%u,\"sound\":%d,\"size\":%d,\"resists\":%d,\"conveys\":%d"
               ",\"flags1\":%lu,\"flags2\":%lu,\"flags3\":%u}%s\n",
               p->cwt, p->cnutrit, p->msound, p->msize, p->mresists, p->mconveys, p->mflags1, p->mflags2,
               p->mflags3, pm + 1 < NUMMONS ? "," : "");
    }
    printf("]\n");
    return 0;
}
