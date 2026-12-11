/* Writes what the core's monster table says about each monster, and what eating its corpse can give, as JSON with
   numbers for codes; names.mjs swaps in the codes' names. */

#include "hack.h"

/* P(level > rn2(n)) */
static double
beats(int level, int n)
{
    return level <= 0 ? 0 : level >= n ? 1 : (double) level / n;
}

/* intrinsic_possible() in eat.c, which can't be linked here */
static int
conveyable(int prop, const struct permonst *p)
{
    switch (prop) {
    case FIRE_RES: return (p->mconveys & MR_FIRE) != 0;
    case SLEEP_RES: return (p->mconveys & MR_SLEEP) != 0;
    case COLD_RES: return (p->mconveys & MR_COLD) != 0;
    case DISINT_RES: return (p->mconveys & MR_DISINT) != 0;
    case SHOCK_RES: return (p->mconveys & MR_ELEC) != 0;
    case POISON_RES: return (p->mconveys & MR_POISON) != 0;
    case ACID_RES: return (p->mconveys & MR_ACID) != 0;
    case STONE_RES: return (p->mconveys & MR_STONE) != 0;
    case TELEPORT: return can_teleport(p);
    case TELEPORT_CONTROL: return control_teleport(p);
    case TELEPAT: return telepathic(p);
    default: return 0;
    }
}

/* The chance should_givit() or temp_givit() in eat.c gives the intrinsic once it's chosen */
static double
givit_chance(int prop, int pm, const struct permonst *p)
{
    int level = p->mlevel;
    double given = prop == POISON_RES && (pm == PM_KILLER_BEE || pm == PM_SCORPION)
                       ? 0.25 * beats(level, 1) + 0.75 * beats(level, 15)
                   : prop == TELEPORT ? beats(level, 10)
                   : prop == TELEPORT_CONTROL ? beats(level, 12)
                   : prop == TELEPAT ? beats(level, 1)
                                     : beats(level, 15);
    double temporary = prop == STONE_RES ? beats(level, 6) : prop == ACID_RES ? beats(level, 3) : 0;
    return 1 - (1 - given) * (1 - temporary);
}

static const struct {
    int prop;
    const char *name;
} props[] = {
    { FIRE_RES, "fire" }, { SLEEP_RES, "sleep" }, { COLD_RES, "cold" }, { DISINT_RES, "disintegration" },
    { SHOCK_RES, "shock" }, { POISON_RES, "poison" }, { ACID_RES, "acid" }, { STONE_RES, "stoning" },
    { TELEPORT, "teleportitis" }, { TELEPORT_CONTROL, "teleportControl" }, { TELEPAT, "telepathy" },
};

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
            putchar('\\');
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
               ",\"flags1\":%lu,\"flags2\":%lu,\"flags3\":%u",
               p->cwt, p->cnutrit, p->msound, p->msize, p->mresists, p->mconveys, p->mflags1, p->mflags2,
               p->mflags3);

        /* corpse_intrinsic(): one candidate chosen evenly, strength from a giant among them, which on its own
           has an even chance; then givit() */
        if (!(p->geno & G_NOCORPSE)) {
            int count = is_giant(p) ? 1 : 0;
            for (size_t j = 0; j < SIZE(props); j++)
                count += conveyable(props[j].prop, p);
            printf(",\"corpse\":{");
            int n = 0;
            if (is_giant(p))
                printf("%s\"strength\":%.4f", n++ ? "," : "", count == 1 ? 0.5 : 1.0 / count);
            for (size_t j = 0; j < SIZE(props); j++)
                if (conveyable(props[j].prop, p))
                    printf("%s\"%s\":%.4f", n++ ? "," : "", props[j].name,
                           givit_chance(props[j].prop, pm, p) / count);
            printf("}");
        }

        /* onscary(): kinds that never respect Elbereth, wherever and however they are */
        boolean elbereth = !(p->mlet == S_HUMAN || unique_corpstat(p) || is_rider(p) || pm == PM_ANGEL
                             || pm == PM_MINOTAUR || (is_minion(p) && p->maligntyp > 0));
        printf(",\"respectsElbereth\":%s}%s\n", elbereth ? "true" : "false", pm + 1 < NUMMONS ? "," : "");
    }
    printf("]\n");
    return 0;
}
