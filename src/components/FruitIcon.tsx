interface FruitIconProps {
  id: string;
  nameMs: string;
  nameZh: string;
  size?: number;
  className?: string;
}

type FruitVisualKind =
  | 'banana'
  | 'watermelon_red'
  | 'watermelon_yellow'
  | 'honeydew'
  | 'rock_melon'
  | 'lime'
  | 'lemon'
  | 'orange'
  | 'pomelo'
  | 'apple_green'
  | 'apple_red'
  | 'pear'
  | 'grape_green'
  | 'grape_red'
  | 'grape_black'
  | 'papaya'
  | 'guava'
  | 'jambu_air'
  | 'pineapple'
  | 'mango'
  | 'dragonfruit'
  | 'durian'
  | 'soursop'
  | 'jackfruit'
  | 'cempedak'
  | 'rambutan_red'
  | 'rambutan_yellow'
  | 'mangosteen'
  | 'longan'
  | 'pulasan'
  | 'starfruit'
  | 'avocado'
  | 'ciku'
  | 'duku_langsat'
  | 'dabai'
  | 'generic';

function resolveFruitVisualKind(id: string, nameMs: string, nameZh: string): FruitVisualKind {
  const hay = `${id} ${nameMs} ${nameZh}`.toUpperCase();

  if (/PISANG|BANANA/.test(hay)) return 'banana';
  if (/DURIAN[-_\s]?BELANDA|SOURSOP|红毛榴/.test(hay)) return 'soursop';
  if (/DURIAN|榴莲|榴梿/.test(hay)) return 'durian';
  if (/CEMPEDAK|尖不辣/.test(hay)) return 'cempedak';
  if (/NANGKA|菠萝蜜/.test(hay)) return 'jackfruit';

  if (/TEMBIKAI[-_\s]?KUNING|YELLOW\s*WATERMELON|黄肉西瓜/.test(hay)) return 'watermelon_yellow';
  if (/TEMBIKAI[-_\s]?MERAH|WATERMELON|西瓜/.test(hay) && !/SUSU|WANGI|HONEY/.test(hay)) {
    return 'watermelon_red';
  }
  if (/ROCK[-_\s]?MELON|哈密瓜/.test(hay)) return 'rock_melon';
  if (/HONEY[-_\s]?DEW|TEMBIKAI[-_\s]?(SUSU|WANGI)|蜜瓜/.test(hay)) return 'honeydew';

  if (/BUAH[-_\s]?NAGA|PITAYA|DRAGON|火龙果/.test(hay)) return 'dragonfruit';
  if (/NANAS|NENAS|PINEAPPLE|黄梨/.test(hay)) return 'pineapple';
  if (/MANGGA|MANGO|芒果|香甜芒|香芒|水仙芒/.test(hay)) return 'mango';
  if (/BETIK|PAPAYA|木瓜/.test(hay)) return 'papaya';
  if (/JAMBU[-_\s]?AIR|LOTUS|水翁|莲雾/.test(hay)) return 'jambu_air';
  if (/JAMBU[-_\s]?BATU|GUAVA|番石榴/.test(hay)) return 'guava';

  if (/LIMAU[-_\s]?(KASTURI|NIPIS)|青柠|酸柑/.test(hay)) return 'lime';
  if (/LEMON|柠檬/.test(hay)) return 'lemon';
  if (/PAMELO|POMELO|LIMAU[-_\s]?BALI|柚子/.test(hay)) return 'pomelo';
  if (/OREN|VALENCIA|MANDARIN|LIMAU[-_\s]?MANIS|芦柑|甜柑|橙/.test(hay)) return 'orange';

  if (/EPAL[-_\s]?HIJAU|GRANNY|青苹果/.test(hay)) return 'apple_green';
  if (/EPAL|APPLE|苹果/.test(hay)) return 'apple_red';
  if (/LAI|PEAR|梨/.test(hay)) return 'pear';

  if (/PULASAN|葡萄桑/.test(hay)) return 'pulasan';
  if (/ANGGUR[-_\s]?HITAM|黑葡萄/.test(hay)) return 'grape_black';
  if (/ANGGUR[-_\s]?HIJAU|青葡萄/.test(hay)) return 'grape_green';
  if (/ANGGUR|GRAPE|葡萄/.test(hay)) return 'grape_red';

  if (/RAMBUTAN[-_\s]?GADING|黄红毛丹/.test(hay)) return 'rambutan_yellow';
  if (/RAMBUTAN|红毛丹/.test(hay)) return 'rambutan_red';
  if (/MANGGIS|MANGOSTEEN|山竹/.test(hay)) return 'mangosteen';
  if (/LONGAN|MATA[-_\s]?KUCING|龙眼/.test(hay)) return 'longan';

  if (/BELIMBING|STARFRUIT|杨桃/.test(hay)) return 'starfruit';
  if (/AVOCADO|牛油果/.test(hay)) return 'avocado';
  if (/CIKU|SAPODILLA|人心果/.test(hay)) return 'ciku';
  if (/DOKONG|DUKU|LANGSAT|龙贡|杜古|冷刹/.test(hay)) return 'duku_langsat';
  if (/DABAI|黑橄榄/.test(hay)) return 'dabai';

  return 'generic';
}

export function FruitIcon({
  id,
  nameMs,
  nameZh,
  size = 42,
  className = '',
}: FruitIconProps) {
  const kind = resolveFruitVisualKind(id, nameMs, nameZh);

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#2a2f24] ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="2.5 2.5 27 27"
        width={Math.round(size * 0.9)}
        height={Math.round(size * 0.9)}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {kind === 'banana' && (
          <>
            <path
              d="M7 22C13 24.5 22.5 19.5 25 8.5C25.4 7 24 6 23 7.2C19.5 14 13.5 17 7.2 17.5C5.5 17.7 5.2 21.2 7 22Z"
              fill="#F5C52C"
              stroke="#B8860B"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path d="M23.5 6.8L25 5.2" stroke="#6B5A1E" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M10.5 19.8C15 19.2 19.5 16.3 22 11.5" stroke="#FFF2A6" strokeWidth="1.3" strokeLinecap="round" />
          </>
        )}

        {(kind === 'watermelon_red' || kind === 'watermelon_yellow') && (
          <>
            <path
              d="M5 18C6.5 24 11.2 27 16 27C20.8 27 25.5 24 27 18H5Z"
              fill="#2E7D32"
            />
            <path
              d="M6.8 18C8.2 22.4 11.8 24.8 16 24.8C20.2 24.8 23.8 22.4 25.2 18H6.8Z"
              fill="#DCECCB"
            />
            <path
              d="M8.3 18C9.6 21.3 12.6 23.3 16 23.3C19.4 23.3 22.4 21.3 23.7 18H8.3Z"
              fill={kind === 'watermelon_yellow' ? '#F5C428' : '#E53946'}
            />
            <circle cx="12.5" cy="20" r="0.9" fill="#2A1C16" />
            <circle cx="16" cy="21" r="0.9" fill="#2A1C16" />
            <circle cx="19.5" cy="20" r="0.9" fill="#2A1C16" />
          </>
        )}

        {kind === 'honeydew' && (
          <>
            <circle cx="16" cy="17" r="10.2" fill="#B8D98A" stroke="#7BA64A" strokeWidth="1.2" />
            <circle cx="16" cy="17" r="7" fill="#E3F2C9" />
            <ellipse cx="16" cy="17" rx="3.4" ry="4" fill="#F8FCEB" />
            <circle cx="15" cy="16" r="0.8" fill="#D49B38" />
            <circle cx="17" cy="17.2" r="0.8" fill="#D49B38" />
            <circle cx="15.8" cy="18.6" r="0.8" fill="#D49B38" />
          </>
        )}

        {kind === 'rock_melon' && (
          <>
            <path
              d="M6 19C7.5 24.5 11.5 27 16 27C20.5 27 24.5 24.5 26 19H6Z"
              fill="#C7AF7E"
              stroke="#9C8454"
              strokeWidth="1.1"
            />
            <path
              d="M8.5 19C9.8 22.8 12.6 24.6 16 24.6C19.4 24.6 22.2 22.8 23.5 19H8.5Z"
              fill="#F28C38"
            />
          </>
        )}

        {kind === 'lime' && (
          <>
            <circle cx="16" cy="17" r="9.5" fill="#3B8E3C" stroke="#256627" strokeWidth="1.2" />
            <circle cx="16" cy="17" r="7" fill="#8CD468" />
            <path d="M16 10.5V23.5M10.5 13.8L21.5 20.2M21.5 13.8L10.5 20.2" stroke="#DDF7C5" strokeWidth="1.1" />
            <path d="M17 6.5C19 5 22 5.5 22.5 7.5C20 8.5 18 8 17 6.5Z" fill="#4FA344" />
          </>
        )}

        {kind === 'lemon' && (
          <>
            <ellipse cx="16" cy="17" rx="10.5" ry="8" transform="rotate(-15 16 17)" fill="#F7D02C" stroke="#C9A20F" strokeWidth="1.2" />
            <path d="M16.5 8.5C19 6 22.5 6.5 23 8.8C20.5 9.8 18 9.6 16.5 8.5Z" fill="#4E9E3D" />
          </>
        )}

        {kind === 'orange' && (
          <>
            <circle cx="16" cy="17.5" r="9.5" fill="#F2841D" stroke="#C4600B" strokeWidth="1.2" />
            <path d="M16 8V5.5" stroke="#5E4623" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M16.5 7C19 5 22.5 5.5 23 8C20.5 9 18 8.6 16.5 7Z" fill="#4E9E3D" />
            <circle cx="12.5" cy="14" r="1.4" fill="#FFAE5C" />
          </>
        )}

        {kind === 'pomelo' && (
          <>
            <path
              d="M16 7C20 7 25 13.5 25 19C25 23.8 21 27 16 27C11 27 7 23.8 7 19C7 13.5 12 7 16 7Z"
              fill="#B7D252"
              stroke="#7A942B"
              strokeWidth="1.2"
            />
            <circle cx="16" cy="19.5" r="5" fill="#F28B8B" opacity="0.85" />
            <path d="M16 7V4.8" stroke="#5A6E23" strokeWidth="1.6" strokeLinecap="round" />
          </>
        )}

        {(kind === 'apple_green' || kind === 'apple_red') && (
          <>
            <path
              d="M16 10.5C13 9 8.5 10.5 7.5 15.5C6.6 20.5 10.2 26.5 14 26.5C15 26.5 15.6 25.8 16 25.8C16.4 25.8 17 26.5 18 26.5C21.8 26.5 25.4 20.5 24.5 15.5C23.5 10.5 19 9 16 10.5Z"
              fill={kind === 'apple_green' ? '#70B841' : '#DC3848'}
              stroke={kind === 'apple_green' ? '#468222' : '#A1202D'}
              strokeWidth="1.2"
            />
            <path d="M16 10.5C16 8.2 16.8 6.5 18 5.5" stroke="#6B4A2B" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M16.5 8C19 6 22 6.5 22.5 8.8C20 9.6 18 9.2 16.5 8Z" fill="#4E9E3D" />
          </>
        )}

        {kind === 'pear' && (
          <>
            <path
              d="M16 8.5C19 8.5 20.5 12 21.5 14.5C23.5 16.8 24.5 19 24 22C23.3 25 20 27 16 27C12 27 8.7 25 8 22C7.5 19 8.5 16.8 10.5 14.5C11.5 12 13 8.5 16 8.5Z"
              fill="#EBC442"
              stroke="#B58E1B"
              strokeWidth="1.2"
            />
            <path d="M16 8.5V5.5" stroke="#6B4A2B" strokeWidth="1.7" strokeLinecap="round" />
            <circle cx="13" cy="21" r="0.8" fill="#B58E1B" />
            <circle cx="18.5" cy="19.5" r="0.8" fill="#B58E1B" />
          </>
        )}

        {(kind === 'grape_green' || kind === 'grape_red' || kind === 'grape_black') && (
          <>
            <path d="M16 5.5V9.5" stroke="#6B4A2B" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M16 7.5C18.5 6 21 6.5 21.5 8.5C19.5 9.3 17.5 9 16 7.5Z" fill="#4E9E3D" />
            {[
              [12.5, 12],
              [16, 12],
              [19.5, 12],
              [11.5, 16],
              [15, 16],
              [18.5, 16],
              [13.2, 20],
              [16.8, 20],
              [15, 24],
            ].map(([cx, cy], i) => (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r="2.8"
                fill={
                  kind === 'grape_green'
                    ? '#84C948'
                    : kind === 'grape_black'
                    ? '#4A2C6B'
                    : '#A8284E'
                }
                stroke={
                  kind === 'grape_green'
                    ? '#589425'
                    : kind === 'grape_black'
                    ? '#2F1947'
                    : '#781834'
                }
                strokeWidth="0.9"
              />
            ))}
          </>
        )}

        {kind === 'papaya' && (
          <>
            <ellipse cx="16" cy="16.5" rx="7.5" ry="10.5" transform="rotate(20 16 16.5)" fill="#7EB842" stroke="#4D7E21" strokeWidth="1.2" />
            <ellipse cx="16" cy="16.5" rx="5.5" ry="8.5" transform="rotate(20 16 16.5)" fill="#F77F2E" />
            <ellipse cx="16" cy="16.5" rx="2.4" ry="4.5" transform="rotate(20 16 16.5)" fill="#FCD39D" />
            <circle cx="16" cy="14.5" r="0.9" fill="#2A1D19" />
            <circle cx="15.3" cy="16.8" r="0.9" fill="#2A1D19" />
            <circle cx="16.7" cy="18.3" r="0.9" fill="#2A1D19" />
          </>
        )}

        {kind === 'guava' && (
          <>
            <circle cx="15" cy="17.5" r="8.5" fill="#77B848" stroke="#497D25" strokeWidth="1.2" />
            <circle cx="19.5" cy="19" r="6.2" fill="#F2949C" stroke="#5D8C35" strokeWidth="1.4" />
            <path d="M15 9V6.5" stroke="#5E4623" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="18.8" cy="18.2" r="0.7" fill="#FFF3B8" />
            <circle cx="20.4" cy="19.6" r="0.7" fill="#FFF3B8" />
          </>
        )}

        {kind === 'jambu_air' && (
          <>
            <path
              d="M16 8.5C18.5 8.5 20.5 11.5 22 15.5C23.5 19.5 22.8 25 19.5 26C17.5 26.6 17 25 16 25C15 25 14.5 26.6 12.5 26C9.2 25 8.5 19.5 10 15.5C11.5 11.5 13.5 8.5 16 8.5Z"
              fill="#E54D69"
              stroke="#A82942"
              strokeWidth="1.2"
            />
            <path d="M16 8.5V5.5" stroke="#5E4623" strokeWidth="1.6" strokeLinecap="round" />
          </>
        )}

        {kind === 'pineapple' && (
          <>
            <path d="M16 4L13.5 10.5H18.5L16 4Z" fill="#3E8E3B" />
            <path d="M11 6.5L14 11H18L21 6.5L17.5 10.5H14.5L11 6.5Z" fill="#4FA84B" />
            <ellipse cx="16" cy="18.5" rx="7.2" ry="8.5" fill="#F2B427" stroke="#BA820B" strokeWidth="1.2" />
            <path d="M11 15L21 22M11 22L21 15" stroke="#C78A10" strokeWidth="1.1" strokeLinecap="round" />
          </>
        )}

        {kind === 'mango' && (
          <>
            <path
              d="M21 8.5C24.5 10 25.5 15 23 19.5C20.5 24 14 26.5 9.5 24.5C6.8 23.2 7.5 20.2 9.5 18.2C12 15.6 13.5 8 21 8.5Z"
              fill="#F59F23"
              stroke="#C47408"
              strokeWidth="1.2"
            />
            <path d="M21 8.5C22.2 6.8 23.5 6 24.5 5.5" stroke="#5E4623" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M18.5 7.2C16.5 5.5 14 6 13.8 8C16 8.8 17.5 8.5 18.5 7.2Z" fill="#4E9E3D" />
          </>
        )}

        {kind === 'dragonfruit' && (
          <>
            <ellipse cx="16" cy="17" rx="7.5" ry="9.5" fill="#D8256E" stroke="#9B154C" strokeWidth="1.2" />
            <path d="M16 7.5L14 4.8L18 5.2L16 7.5Z" fill="#6CB842" />
            <path d="M9.5 13L6.8 11.2L10 10.5L9.5 13Z" fill="#6CB842" />
            <path d="M22.5 13L25.2 11.2L22 10.5L22.5 13Z" fill="#6CB842" />
            <path d="M9.5 21.5L7 22.8L10.2 23.5L9.5 21.5Z" fill="#6CB842" />
            <path d="M22.5 21.5L25 22.8L21.8 23.5L22.5 21.5Z" fill="#6CB842" />
          </>
        )}

        {(kind === 'durian' || kind === 'soursop') && (
          <>
            <path
              d="M16 6L18.5 8.5L22 7.5L22.5 11L26 12.5L24.5 16L26.5 19.5L23.5 21.8L23.8 25.2L20 25L17.5 27.5L14.5 25L10.8 26L11 22.5L7.5 21L8.5 17.5L6.5 14L9.5 11.5L9.8 8L13.5 8.5L16 6Z"
              fill={kind === 'soursop' ? '#4C9A43' : '#9E9A38'}
              stroke={kind === 'soursop' ? '#2E6A28' : '#6B671E'}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <ellipse
              cx="16"
              cy="17.5"
              rx="4.2"
              ry="5"
              fill={kind === 'soursop' ? '#F5F7EF' : '#FCE068'}
            />
          </>
        )}

        {(kind === 'jackfruit' || kind === 'cempedak') && (
          <>
            <ellipse
              cx="16"
              cy="17"
              rx={kind === 'cempedak' ? '6.2' : '8.2'}
              ry="9.8"
              transform="rotate(-12 16 17)"
              fill={kind === 'cempedak' ? '#C4A63B' : '#80A83B'}
              stroke={kind === 'cempedak' ? '#8C721D' : '#527021'}
              strokeWidth="1.2"
            />
            <circle cx="13.5" cy="14" r="1" fill="#465D1B" />
            <circle cx="17.5" cy="13.5" r="1" fill="#465D1B" />
            <circle cx="14.5" cy="18" r="1" fill="#465D1B" />
            <circle cx="18.5" cy="17.5" r="1" fill="#465D1B" />
            <circle cx="16" cy="21.5" r="1" fill="#465D1B" />
          </>
        )}

        {(kind === 'rambutan_red' || kind === 'rambutan_yellow') && (
          <>
            <path
              d="M16 5.5V9M22.5 8.5L20 11M26 15.5H22.5M23 22.5L20.5 20M16 26.5V23M9.5 22.5L12 20M6 15.5H9.5M9.5 8.5L12 11"
              stroke="#6CB246"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle
              cx="16"
              cy="16"
              r="7.2"
              fill={kind === 'rambutan_yellow' ? '#F0B628' : '#D93044'}
              stroke={kind === 'rambutan_yellow' ? '#B5820B' : '#9E1B2A'}
              strokeWidth="1.2"
            />
          </>
        )}

        {kind === 'mangosteen' && (
          <>
            <circle cx="16" cy="18" r="8.8" fill="#5D2258" stroke="#3B1237" strokeWidth="1.2" />
            <path d="M12.5 10.5C13.8 8.5 15 8.5 16 9.5C17 8.5 18.2 8.5 19.5 10.5L16 12L12.5 10.5Z" fill="#5D9E43" />
            <path d="M16 9.5V6.5" stroke="#4D7E35" strokeWidth="1.6" strokeLinecap="round" />
          </>
        )}

        {kind === 'longan' && (
          <>
            <path d="M16 5.5L13 11.5M16 5.5L19.5 12" stroke="#6B532B" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="12.5" cy="16.5" r="5" fill="#CFA468" stroke="#9B7139" strokeWidth="1.1" />
            <circle cx="19.5" cy="18" r="5" fill="#DBB278" stroke="#9B7139" strokeWidth="1.1" />
            <circle cx="19.5" cy="18" r="1.5" fill="#472F19" />
          </>
        )}

        {kind === 'pulasan' && (
          <>
            <circle cx="16" cy="16.5" r="8.5" fill="#8C2038" stroke="#5E1122" strokeWidth="1.2" />
            <circle cx="13" cy="14" r="1.1" fill="#C44D65" />
            <circle cx="18.5" cy="14.5" r="1.1" fill="#C44D65" />
            <circle cx="16" cy="18.5" r="1.1" fill="#C44D65" />
            <circle cx="13" cy="20" r="1.1" fill="#C44D65" />
          </>
        )}

        {kind === 'starfruit' && (
          <path
            d="M16 5.5L18.9 12.1L26 12.8L20.6 17.5L22.2 24.5L16 20.8L9.8 24.5L11.4 17.5L6 12.8L13.1 12.1L16 5.5Z"
            fill="#F4C72F"
            stroke="#B68B12"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        )}

        {kind === 'avocado' && (
          <>
            <path
              d="M16 6.5C19.2 6.5 22.8 14 22.8 19.5C22.8 24 19.8 26.8 16 26.8C12.2 26.8 9.2 24 9.2 19.5C9.2 14 12.8 6.5 16 6.5Z"
              fill="#467A34"
            />
            <path
              d="M16 8.5C18.4 8.5 21 14.5 21 19.2C21 22.8 18.8 25 16 25C13.2 25 11 22.8 11 19.2C11 14.5 13.6 8.5 16 8.5Z"
              fill="#B9D96C"
            />
            <circle cx="16" cy="19.5" r="3.4" fill="#7D4C29" />
          </>
        )}

        {kind === 'ciku' && (
          <>
            <ellipse cx="16" cy="17" rx="7.5" ry="9" fill="#B57B48" stroke="#7E502A" strokeWidth="1.2" />
            <path d="M16 8V5.5" stroke="#5E3C1E" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="13.5" cy="14" r="1.2" fill="#D49B68" />
          </>
        )}

        {kind === 'duku_langsat' && (
          <>
            <path d="M16 5.5L13 11.5M16 5.5L19 11.5" stroke="#7D6940" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="12.5" cy="15.5" r="4.6" fill="#E6CF8E" stroke="#AD924E" strokeWidth="1.1" />
            <circle cx="19.5" cy="16" r="4.6" fill="#EEDDAA" stroke="#AD924E" strokeWidth="1.1" />
            <circle cx="16" cy="21" r="4.6" fill="#E3C77C" stroke="#AD924E" strokeWidth="1.1" />
          </>
        )}

        {kind === 'dabai' && (
          <>
            <ellipse cx="16" cy="17" rx="6" ry="9" transform="rotate(15 16 17)" fill="#4A2F63" stroke="#2D1A40" strokeWidth="1.2" />
            <path d="M17.5 8.5C19.5 6.5 22 7 22.5 9C20.5 9.8 18.5 9.5 17.5 8.5Z" fill="#4E9E3D" />
          </>
        )}

        {kind === 'generic' && (
          <>
            <circle cx="16" cy="17.5" r="8.5" fill="#8F9A3C" stroke="#5C6423" strokeWidth="1.2" />
            <path d="M16 9C17.5 6.8 20 6.5 21 8C19 9 17.5 9.2 16 9Z" fill="#4E9E3D" />
          </>
        )}
      </svg>
    </span>
  );
}
