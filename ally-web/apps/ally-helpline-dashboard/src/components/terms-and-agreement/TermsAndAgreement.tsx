import { useState } from "react";

import { useTranslation } from "react-i18next";

import { Button, Checkbox, Dialog } from "@ally-ui-mono/design-system";
import { PRIVACY_POLICY_URL } from "@constants";
import { parseContent } from "@utils";

const TermsAndAgreement = ({ isOpen, handleAgreeButtonClick }) => {
  const { t } = useTranslation();
  const [agreeCheck, setAgreeCheck] = useState<boolean>(false);

  const sections = t("terms.sections", { returnObjects: true }) as Array<{
    heading: string;
    content: string[];
  }>;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={() => {}}
      title={t("terms.title")}
      size="md"
      footer={
        <>
          <Checkbox
            label={t("terms.agreeLabel")}
            checked={agreeCheck}
            onCheckedChange={setAgreeCheck}
          />
          <Button variant="primary" onClick={handleAgreeButtonClick} disabled={!agreeCheck}>
            {t("terms.agreeButton")}
          </Button>
        </>
      }
    >
      <div>
        <div className="border-b border-border-light">
          {sections.map(item => (
            <div className="flex flex-col p-2 font-primary" key={item.heading}>
              <div className="flex gap-2 font-semibold mb-1">
                <span>{item.heading}</span>
              </div>

              <div className="text-gray-700">
                {item.content.map((content, index) => (
                  <div key={index} className="flex flex-row w-full">
                    <div className="w-[6px] h-[6px] bg-typography-900 rounded-full mr-2 ml-3 mt-[9px]" />
                    <div className="ds-type-body-compact flex flex-wrap text-typography-800 w-[96%]">
                      {parseContent(content)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="ds-type-caption text-ds-ink text-center pt-2">
          {t("terms.footerPrefix")}
          <a
            href={PRIVACY_POLICY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary-600 underline ml-1"
          >
            {t("terms.footerLinkText")}
          </a>
          .
        </div>
      </div>
    </Dialog>
  );
};

export default TermsAndAgreement;
